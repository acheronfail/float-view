@testable import FloatViewBackend
import Foundation
import XCTest

final class LiveActivityStateTests: XCTestCase {
  func testNativeProjectionDecodesWithoutFrontend() throws {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    let data = Data(#"{"footpad_left":"active","footpad_right":"warning","status":"Stopped","generation":7,"observed_at":1800000000000,"source":"motor","percentage":82,"distance_meters":1234,"battery_voltage":75.56,"battery_percent":67,"highest_temperature_c":54,"temperature_source":"Motor","imperial_distance":true,"imperial_temperature":false}"#
      .utf8)
    let state = try decoder.decode(LiveActivityState.self, from: data)
    XCTAssertEqual(state.generation, 7)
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
}
