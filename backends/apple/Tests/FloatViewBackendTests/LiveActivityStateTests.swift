@testable import FloatViewBackend
import Foundation
import XCTest

final class LiveActivityStateTests: XCTestCase {
  func testNativeProjectionDecodesWithoutFrontend() throws {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    let data = Data(#"{"package_action":{"generation":9,"enabled":false},"footpad_left":"active","footpad_right":"warning","status":"Stopped","generation":7,"observed_at":1800000000000,"source":"motor","percentage":82,"distance_meters":1234,"battery_voltage":75.56,"battery_percent":67,"highest_temperature_c":54,"temperature_source":"Motor","imperial_distance":true,"imperial_temperature":false}"#
      .utf8)
    let state = try decoder.decode(LiveActivityState.self, from: data)
    XCTAssertEqual(state.generation, 7)
    XCTAssertEqual(state.packageAction, .init(generation: 9, enabled: false))
    XCTAssertEqual(state.observedAt, 1800000000000)
    XCTAssertEqual(state.source, "motor")
    XCTAssertEqual(state.percentage, 82)
    XCTAssertEqual(state.distanceMeters, 1234)
    XCTAssertEqual(state.batteryPercent, 67)
    XCTAssertEqual(state.batteryVoltage, 75.56)
    XCTAssertEqual(state.highestTemperatureC, 54)
    XCTAssertEqual(state.temperatureSource, "Motor")
    XCTAssertTrue(state.imperialDistance)
    XCTAssertFalse(state.imperialTemperature)
    XCTAssertEqual(state.status, "Stopped")
    XCTAssertEqual(state.footpadLeft, "active")
    XCTAssertEqual(state.footpadRight, "warning")
  }

  func testOnlyExplicitConfirmationCanDisable() {
    var interaction = LiveActivityInteraction()
    let disable = LiveActivityState.PackageAction(generation: 3, enabled: false)
    interaction.receive(disable)
    let initial = interaction.token
    XCTAssertNil(interaction.tap(token: initial, cancel: false, uptime: 1))
    XCTAssertTrue(interaction.confirming)
    let confirm = interaction.token
    interaction.receive(disable)
    XCTAssertNil(interaction.tap(token: initial, cancel: false, uptime: 2))
    XCTAssertEqual(interaction.tap(token: confirm, cancel: false, uptime: 3), disable)
    XCTAssertFalse(interaction.confirming)
    XCTAssertNil(interaction.tap(token: confirm, cancel: false, uptime: 4))
  }

  func testCancelExpiryAndEligibilityChangesInvalidateConfirmation() {
    var interaction = LiveActivityInteraction()
    let disable = LiveActivityState.PackageAction(generation: 1, enabled: false)
    interaction.receive(disable)
    for reason in ["cancel", "expiry", "riding", "reconnect", "dismissal"] {
      XCTAssertNil(interaction.tap(token: interaction.token, cancel: false, uptime: 10))
      let confirm = interaction.token
      switch reason {
      case "cancel": XCTAssertNil(interaction.tap(token: confirm, cancel: true, uptime: 11))
      case "expiry": interaction.expire(at: 20)
      case "riding": interaction.receive(nil)
      case "reconnect": interaction.receive(.init(generation: 2, enabled: false))
      default: interaction.reset()
      }
      interaction.receive(disable)
      XCTAssertNil(interaction.tap(token: confirm, cancel: false, uptime: 21))
      XCTAssertFalse(interaction.confirming)
    }
  }

  func testEnableIsSingleUseAndCannotReverseDirection() {
    var interaction = LiveActivityInteraction()
    let enable = LiveActivityState.PackageAction(generation: 2, enabled: true)
    interaction.receive(enable)
    let token = interaction.token
    XCTAssertEqual(interaction.tap(token: token, cancel: false, uptime: 1), enable)
    XCTAssertNil(interaction.tap(token: token, cancel: false, uptime: 2))
    interaction.receive(.init(generation: 2, enabled: false))
    XCTAssertNil(interaction.tap(token: token, cancel: false, uptime: 3))
    XCTAssertFalse(interaction.confirming)
  }
}
