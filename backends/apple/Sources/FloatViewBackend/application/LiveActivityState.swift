import Foundation

/// Bounded presentation supplied by the process owner, independent of WebViews.
public struct LiveActivityState: Codable, Hashable, Sendable {
  public struct PackageAction: Codable, Hashable, Sendable {
    public let generation: UInt64
    public let enabled: Bool
  }

  public let packageAction: PackageAction?
  public let generation: UInt64
  public let observedAt: Int64?
  public let source: String?
  public let percentage: Double?
  /// Shared current-ride total, including saved distance restored on resume.
  public let distanceMeters: Double?
  public let batteryPercent: Double?
  public let batteryVoltage: Double?
  public let highestTemperatureC: Double?
  public let temperatureSource: String?
  public let status: String?
  public let footpadLeft: String
  public let footpadRight: String
  public let imperialDistance: Bool
  public let imperialTemperature: Bool
}

/// The app keeps the actual target. The widget can only return a token for
/// the displayed step, so duplicate Disable taps can never confirm it.
struct LiveActivityInteraction {
  typealias Action = LiveActivityState.PackageAction

  private(set) var action: Action?
  private(set) var token = UUID()
  private var confirmationDeadline: TimeInterval?
  var confirming: Bool {
    confirmationDeadline != nil
  }

  mutating func receive(_ next: Action?) {
    guard next != action else { return }
    action = next
    reset()
  }

  mutating func reset() {
    token = UUID()
    confirmationDeadline = nil
  }

  mutating func expire(at uptime: TimeInterval) {
    if let confirmationDeadline, uptime >= confirmationDeadline {
      reset()
    }
  }

  mutating func tap(token: UUID, cancel: Bool, uptime: TimeInterval) -> Action? {
    expire(at: uptime)
    guard self.token == token, let action else { return nil }
    let submit = action.enabled || confirming
    reset()
    guard !cancel else { return nil }
    if submit {
      return action
    }
    confirmationDeadline = uptime + 10
    return nil
  }
}
