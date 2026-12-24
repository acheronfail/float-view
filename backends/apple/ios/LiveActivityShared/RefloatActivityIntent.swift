import AppIntents
import Foundation

/// LiveActivityIntent runs in the app. Only the current process owner
/// installs a handler, and a cold launch never queues a board action.
struct RefloatActivityIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Change Refloat balancing"
  static let isDiscoverable = false
  static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
  @MainActor static var handle: ((UUID, Bool) async -> Void)?

  @Parameter(title: "Displayed action") var token: String
  @Parameter(title: "Cancel") var cancel: Bool

  init() {}

  init(token: UUID, cancel: Bool = false) {
    self.token = token.uuidString
    self.cancel = cancel
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    if let id = UUID(uuidString: token) {
      await Self.handle?(id, cancel)
    }
    return .result()
  }
}
