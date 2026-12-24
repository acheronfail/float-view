import ActivityKit
import Foundation
import OSLog
import UIKit

/// One latest-value mailbox and one serial ActivityKit worker; telemetry never
/// creates an unbounded queue of tasks. The OS still controls rendering cadence.
final class RideActivityController: @unchecked Sendable {
  private static let logger = Logger(subsystem: "fail.acheron.floatview", category: "LiveActivity")
  private let lock = NSLock()
  private var latest: LiveActivityState?
  private var interaction = LiveActivityInteraction()
  @MainActor weak var service: SharedService?
  @MainActor private var refreshing: CheckedContinuation<Void, Never>?
  @MainActor private var handlingTap = false
  private var worker: Task<Void, Never>?
  private var timer: Task<Void, Never>?
  private var reconnectTimer: Task<Void, Never>?
  private var activityObserver: Task<Void, Never>?
  @MainActor private var reconnectTask: UIBackgroundTaskIdentifier = .invalid
  @MainActor private var reconnectToken: UUID?
  private let wake: AsyncStream<Void>.Continuation
  @MainActor private var activity: Activity<RideActivityAttributes>?
  @MainActor private var lifecycle = LiveActivityLifecyclePolicy()
  @MainActor private var policy = LiveActivityUpdatePolicy()
  @MainActor private var lastContent: RideActivityAttributes.ContentState?
  @MainActor private weak static var current: RideActivityController?
  @MainActor private static var showRequested = false
  @MainActor private var baseline = false
  @MainActor private var explicitlyRequested = false

  /// The explicit Shortcuts action may run before SwiftUI creates the app owner.
  @MainActor
  static func requestPresentation() {
    if let current {
      current.explicitlyRequested = true
      current.wake.yield(())
    } else {
      showRequested = true
    }
  }

  func foregroundChanged() {
    wake.yield(())
  }

  @MainActor private var themePreference: ThemePreference = .system

  @MainActor
  func setThemePreference(_ preference: ThemePreference) {
    themePreference = preference
    wake.yield(())
  }

  @MainActor
  private var isDark: Bool {
    switch themePreference {
    case .dark: true
    case .light: false
    case .system:
      UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        .first?.traitCollection.userInterfaceStyle == .dark
    }
  }

  @MainActor
  init() {
    let (events, continuation) = AsyncStream<Void>.makeStream(bufferingPolicy: .bufferingNewest(1))
    wake = continuation
    Self.current = self
    RefloatActivityIntent.handle = { [weak self] token, cancel in
      await self?.handleTap(token, cancel: cancel)
    }
    if Self.showRequested {
      explicitlyRequested = true
      Self.showRequested = false
    }
    #if DEBUG
      baseline = ProcessInfo.processInfo.environment["FLOAT_VIEW_LIVE_ACTIVITY_BASELINE"] == "1"
    #endif
    let baselineMode = baseline
    Self.logger.info("worker_started baseline=\(baselineMode, privacy: .public)")
    worker = Task { [weak self] in
      // A new process has a new connection owner. Remove orphaned activities.
      for activity in Activity<RideActivityAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
      for await _ in events {
        guard let self, !Task.isCancelled else { return }
        let completion = refreshing
        refreshing = nil
        await reconcile()
        completion?.resume()
      }
    }
    // Fallback for freshness deadlines, bounded retries and system appearance.
    timer = Task {
      while !Task.isCancelled {
        try? await Task.sleep(for: .seconds(1))
        if !Task.isCancelled {
          continuation.yield(())
        }
      }
    }
    wake.yield(())
  }

  @MainActor
  private func handleTap(_ token: UUID, cancel: Bool) async {
    guard !handlingTap, let service, let activity, activity.activityState == .active,
          lastContent?.control?.token == token,
          let deadline = activity.content.staleDate, Date() < deadline else { return }
    handlingTap = true
    defer { handlingTap = false }
    let action = lock.withLock {
      interaction.tap(token: token, cancel: cancel, uptime: ProcessInfo.processInfo.systemUptime)
    }
    if let action {
      await service.liveActivityTap(action)
    }
    // Keep the intent alive through the next serialized ActivityKit submission.
    await withCheckedContinuation { continuation in
      refreshing = continuation
      wake.yield(())
    }
  }

  @MainActor
  private func reconcile() async {
    let (state, control) = lock.withLock {
      interaction.expire(at: ProcessInfo.processInfo.systemUptime)
      let control = interaction.action.map {
        RideActivityAttributes.ContentState.Control(
          token: interaction.token, enable: $0.enabled, confirming: interaction.confirming
        )
      }
      return (latest, control)
    }
    lifecycle.receive(generation: state?.generation)
    if let current = activity, current.attributes.generation != state?.generation {
      await endActivity(current, reason: "connection_finished")
      wake.yield(())
      return
    }
    if let current = activity,
       current.activityState == .dismissed || current.activityState == .ended
    {
      releaseReconnectTask()
      let dismissed = current.activityState == .dismissed
      lifecycle.activityFinished(dismissed ? .dismissed : .ended)
      lock.withLock { interaction.reset() }
      wake.yield(())
      activityObserver?.cancel()
      activityObserver = nil
      activity = nil
      policy = LiveActivityUpdatePolicy()
      lastContent = nil
      Self.logger.info("activity_finished dismissed=\(dismissed, privacy: .public)")
      return
    }
    if explicitlyRequested {
      lifecycle.show()
      explicitlyRequested = false
    }
    let foreground = UIApplication.shared.applicationState == .active
    let reconnecting = state?.status == "Reconnecting"
    let uptime = ProcessInfo.processInfo.systemUptime
    lifecycle.reconnectChanged(reconnecting: reconnecting, foreground: foreground, uptime: uptime)
    if let current = activity, lifecycle.reconnectDeadline != nil {
      if lifecycle.shouldEndReconnect(uptime: uptime) {
        await endActivity(current, reason: "reconnect_grace_expired")
        return
      }
      if reconnectTask == .invalid {
        let activityID = current.id
        let token = UUID()
        reconnectToken = token
        reconnectTask = UIApplication.shared.beginBackgroundTask(withName: "Live Activity reconnect") { [weak self] in
          Task { @MainActor [weak self] in
            await self?.expireReconnect(token: token, activityID: activityID, reason: "background_execution_expired")
          }
        }
        if reconnectTask == .invalid {
          await endActivity(current, reason: "background_execution_denied")
          return
        }
        let remaining = max(0, (lifecycle.reconnectDeadline ?? uptime) - uptime)
        reconnectTimer = Task { @MainActor [weak self] in
          do {
            try await Task.sleep(for: .seconds(remaining))
          } catch { return }
          guard let self, self.reconnectToken == token else { return }
          self.reconnectTimer = nil
          await self.expireReconnect(token: token, activityID: activityID, reason: "reconnect_grace_expired")
        }
      }
    } else {
      releaseReconnectTask()
    }
    if let state {
      let content = RideActivityAttributes.ContentState(
        source: state.source, percentage: state.percentage,
        distanceMeters: state.distanceMeters, batteryPercent: state.batteryPercent,
        batteryVoltage: state.batteryVoltage,
        highestTemperatureC: state.highestTemperatureC, temperatureSource: state.temperatureSource,
        status: state.status, footpadLeft: state.footpadLeft, footpadRight: state.footpadRight,
        imperialDistance: state.imperialDistance, imperialTemperature: state.imperialTemperature,
        observedAt: state.observedAt.map { Date(timeIntervalSince1970: Double($0) / 1000) },
        isDark: isDark, control: control
      )
      let payload = ActivityContent(
        state: content,
        staleDate: (content.observedAt ?? .distantPast).addingTimeInterval(LiveActivityUpdatePolicy.staleAfter)
      )
      let presentation = LiveActivityUpdatePolicy.Presentation(
        source: content.status == nil ? content.source : nil,
        load: content.status == nil ? content.loadText : "—", distance: content.distanceText,
        battery: content.batteryText, voltage: content.voltageText,
        temperature: content.temperatureText, temperatureSource: content.temperatureSource,
        temperatureRGB: content.temperatureRGB,
        status: content.status, footpadLeft: content.footpadLeft, footpadRight: content.footpadRight,
        imperialDistance: content.usesImperialDistance, imperialTemperature: content.usesImperialTemperature
      )
      let now = Date()
      let uptime = ProcessInfo.processInfo.systemUptime
      if let current = activity {
        let presentationChanged = content.isDark != lastContent?.isDark || content.control != lastContent?.control
        let reason = presentationChanged ? LiveActivityUpdatePolicy.Reason.transition : baseline
          ? (content != lastContent ? LiveActivityUpdatePolicy.Reason.baseline : nil)
          : policy.reason(for: presentation, observedAt: content.observedAt, now: now, uptime: uptime)
        if let reason {
          // Unified logging supplies wall-clock start/completion timestamps.
          // No addresses, activity IDs, or telemetry values are logged.
          let age = Self.sourceAgeMilliseconds(content.observedAt)
          Self.logger
            .info("update_begin reason=\(reason.rawValue, privacy: .public) source_age_ms=\(age, privacy: .public)")
          await current.update(payload)
          // Expiration can end this activity while ActivityKit suspends update.
          guard activity?.id == current.id else { return }
          let duration = Int((ProcessInfo.processInfo.systemUptime - uptime) * 1000)
          let completedAge = Self.sourceAgeMilliseconds(content.observedAt)
          Self.logger
            .info(
              "update_end duration_ms=\(duration, privacy: .public) source_age_ms=\(completedAge, privacy: .public)"
            )
          policy.submitted(presentation, observedAt: content.observedAt, now: now, uptime: uptime)
          lastContent = content
        }
      } else if lifecycle.canStart(
        foreground: foreground,
        enabled: ActivityAuthorizationInfo().areActivitiesEnabled, uptime: uptime
      ) {
        do {
          activity = try Activity.request(
            attributes: RideActivityAttributes(generation: state.generation),
            content: payload, pushType: nil
          )
          if let activity {
            activityObserver = Task { [weak self] in
              for await _ in activity.activityStateUpdates {
                guard !Task.isCancelled else { return }
                self?.wake.yield(())
              }
            }
          }
          policy.submitted(presentation, observedAt: content.observedAt, now: now, uptime: uptime)
          lastContent = content
          Self.logger.info("activity_started")
        } catch {
          // Authorization or system capacity may change. Bound retries.
          lifecycle.startFailed(uptime: ProcessInfo.processInfo.systemUptime)
          Self.logger.info("activity_start_failed retry_seconds=30")
        }
      }
    }
  }

  @MainActor
  private func expireReconnect(token: UUID, activityID: String, reason: String) async {
    guard reconnectToken == token, let current = activity, current.id == activityID else { return }
    // The latest mailbox may have recovered while the serial worker awaits update.
    let latest = snapshot()
    if UIApplication.shared.applicationState == .active ||
      (latest?.generation == current.attributes.generation && latest?.status != "Reconnecting")
    {
      releaseReconnectTask()
      wake.yield(())
      return
    }
    await endActivity(current, reason: reason)
  }

  @MainActor
  private func releaseReconnectTask() {
    reconnectTimer?.cancel()
    reconnectTimer = nil
    let task = reconnectTask
    reconnectTask = .invalid
    reconnectToken = nil
    if task != .invalid {
      UIApplication.shared.endBackgroundTask(task)
    }
  }

  @MainActor
  private func endActivity(_ current: Activity<RideActivityAttributes>, reason: String) async {
    guard activity?.id == current.id else { return }
    lock.withLock { interaction.reset() }
    // Detach before awaiting so expiry and the serial worker cannot end it twice.
    activity = nil
    activityObserver?.cancel()
    activityObserver = nil
    policy = LiveActivityUpdatePolicy()
    lastContent = nil
    reconnectTimer?.cancel()
    reconnectTimer = nil
    let task = reconnectTask
    reconnectTask = .invalid
    reconnectToken = nil
    await current.end(nil, dismissalPolicy: .immediate)
    // Keep execution until ActivityKit finishes; never release a replacement's task.
    if task != .invalid {
      UIApplication.shared.endBackgroundTask(task)
    }
    Self.logger.info("activity_ended reason=\(reason, privacy: .public)")
  }

  private static func sourceAgeMilliseconds(_ observedAt: Date?) -> Int {
    guard let observedAt else { return -1 }
    return Int(min(86_400_000, max(0, Date().timeIntervalSince(observedAt) * 1000)))
  }

  private func snapshot() -> LiveActivityState? {
    lock.withLock { latest }
  }

  func receive(_ state: LiveActivityState?) {
    lock.withLock {
      latest = state
      // Observe every eligibility transition, even if the renderer coalesces it.
      interaction.receive(state?.packageAction)
    }
    wake.yield(())
  }

  deinit {
    wake.finish()
    worker?.cancel()
    timer?.cancel()
    reconnectTimer?.cancel()
    activityObserver?.cancel()
  }
}
