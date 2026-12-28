import Foundation
import UserNotifications

/// Accessed on the service queue. The system holds its delegate weakly.
final class AnnouncementNotifications: NSObject, UNUserNotificationCenterDelegate {
  enum Kind: String, CaseIterable {
    case event = "float-view.ride-announcement"
    case battery = "float-view.battery-warning"
    case temperature = "float-view.temperature-warning"

    var title: String {
      switch self {
      case .event: "Ride alert"
      case .battery: "Battery warning"
      case .temperature: "High temperature"
      }
    }
  }

  private var center: UNUserNotificationCenter?
  private var showingWarnings: Set<Kind> = []
  private var eventDeadline: TimeInterval?

  func start() {
    #if !FLOAT_VIEW_CONFORMANCE
      // Command-line SwiftPM hosts do not have a notification-capable app bundle.
      guard Bundle.main.bundleURL.pathExtension == "app" else { return }
      center = UNUserNotificationCenter.current()
      center?.delegate = self
      clear()
    #endif
  }

  func readAccess(_ report: @escaping @Sendable (String) -> Void) {
    center?.getNotificationSettings { settings in
      switch settings.authorizationStatus {
      case .notDetermined: report("notDetermined")
      case .denied: report("denied")
      case .authorized, .provisional: report("granted")
      default: report("unknown")
      }
    }
  }

  func requestAccess(_ complete: @escaping @Sendable (Bool) -> Void) {
    guard let center else { complete(false); return }
    center.requestAuthorization(options: [.alert]) { _, error in complete(error == nil) }
  }

  func clear() {
    for kind in Kind.allCases { clear(kind) }
  }

  func expireEvent() {
    if let eventDeadline, ProcessInfo.processInfo.systemUptime >= eventDeadline { clear(.event) }
  }

  private func clear(_ kind: Kind) {
    if kind == .event { eventDeadline = nil }
    showingWarnings.remove(kind)
    center?.removePendingNotificationRequests(withIdentifiers: [kind.rawValue])
    center?.removeDeliveredNotifications(withIdentifiers: [kind.rawValue])
  }

  func show(_ kind: Kind, body: String?) {
    guard let body else { clear(kind); return }
    let content = UNMutableNotificationContent()
    content.title = kind.title
    content.body = body
    if kind == .event {
      eventDeadline = ProcessInfo.processInfo.systemUptime + 30
    } else if !showingWarnings.insert(kind).inserted {
      content.interruptionLevel = .passive
    }
    let request = UNNotificationRequest(identifier: kind.rawValue, content: content, trigger: nil)
    center?.add(request) { _ in }
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping @Sendable (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler(notification.request.content.interruptionLevel == .passive ? [.list] : [.banner, .list])
  }
}
