// Independent software-host protocol fixture. No production codec imports.
import { FrameAssembler, encodeFrame } from './frame.ts';
import { RefloatControlModel } from './refloat-controls.ts';
import {
  motorConfigurationForVersion,
  appConfigurationForVersion,
  applyWheelDiameterWrite,
  thor300,
  firmwareVariants,
  type FirmwareVersion,
} from './firmware.ts';
import { refloatCodecs, type RefloatVersion } from './refloat.ts';
import { idleTelemetry, type TelemetrySource } from './telemetry.ts';
import { RefloatConfigurationModel } from './refloat-configuration.ts';
export class SoftwarePeripheral {
  private readonly telemetry?: TelemetrySource;
  private readonly refloatVersion: RefloatVersion;
  private readonly uartTilt: boolean;
  private controls: RefloatControlModel;
  private readonly firmware: FirmwareVersion;
  private readonly motorLayout: NonNullable<ReturnType<typeof motorConfigurationForVersion>>;
  private motorConfiguration: Uint8Array;
  private remoteTilt: { value: number; at: number } | undefined;
  constructor(
    telemetry?: TelemetrySource,
    refloatVersion: RefloatVersion = '1.0.0',
    uartTilt = false,
    firmware: FirmwareVersion = '6.06'
  ) {
    this.telemetry = telemetry;
    this.uartTilt = uartTilt;
    this.firmware = firmware;
    const { major, minor } = firmwareVariants[firmware];
    this.motorLayout = motorConfigurationForVersion(major, minor)!;
    this.motorConfiguration = this.motorLayout.bytes;
    this.refloatVersion = refloatVersion;
    this.configuration = RefloatConfigurationModel.forVersion(refloatVersion, uartTilt);
    this.controls = new RefloatControlModel(refloatVersion, { fatalErrorLatched: false });
    if (refloatCodecs[refloatVersion].alertProfile === 'firmwareAndImuTimeout') {
      this.controls.recordImuTimeout(true);
      this.controls.recordImuTimeout(false);
    }
  }
  private frames = new FrameAssembler();
  private configuration?: RefloatConfigurationModel;
  reset() {
    this.frames = new FrameAssembler();
    this.configuration?.reset();
    this.remoteTilt = undefined;
    this.motorConfiguration = this.motorLayout.bytes;
  }
  disconnect() {
    this.remoteTilt = undefined;
    this.frames = new FrameAssembler();
  }
  fork(): SoftwarePeripheral {
    const copy = new SoftwarePeripheral(this.telemetry, this.refloatVersion, this.uartTilt, this.firmware);
    copy.frames = this.frames.fork();
    copy.configuration = this.configuration?.fork();
    copy.controls = this.controls.fork();
    copy.remoteTilt = this.remoteTilt;
    copy.motorConfiguration = this.motorConfiguration.slice();
    return copy;
  }
  receive(bytes: Uint8Array, consume?: (frame: Uint8Array) => void): Uint8Array[] {
    const responses: Uint8Array[] = [];
    for (const request of this.frames.append(bytes)) {
      const payload = this.respond(request);
      if (!payload) continue;
      const frame = encodeFrame(payload);
      if (consume) consume(frame);
      else responses.push(frame);
    }
    return responses;
  }
  private respond(request: Uint8Array): Uint8Array | undefined {
    const hex = (s: string) => new Uint8Array(Buffer.from(s, 'hex'));
    const same = (...expected: number[]) =>
      request.length === expected.length && request.every((v, i) => v === expected[i]);
    const { major, minor } = firmwareVariants[this.firmware];
    if (same(0))
      return Uint8Array.from([
        0,
        major,
        minor,
        ...Buffer.from('THOR300\0'),
        ...thor300.uuid,
        0,
        0,
        0,
        1,
        0,
        0,
        0,
        0,
        ...Buffer.from('VESC\0'),
      ]);
    if (same(62)) return Uint8Array.of(62, 42);
    if (same(34, 42, 0)) return hex('00060056424d530000112233445566778899aabb00000101');
    if (same(34, 42, 96))
      return hex(
        '6003010b0003412140ff43a158ff445120000004e20000f424031068105e10540100010209f60a410abe09ab14820b6d036b03b62a428000004480000042000000440000002794014f4b00'
      );
    if (same(17)) {
      const config = appConfigurationForVersion(major, minor)!;
      if (!this.uartTilt) config[144] = 1;
      return config;
    }
    if (request[0] === 35) {
      const shape = [35, 128, request[2]!, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];
      if (!this.uartTilt || !same(...shape)) throw new Error('Unexpected virtual joystick write');
      this.remoteTilt = { value: (request[2]! - 128) / 128, at: performance.now() };
      return;
    }
    if (same(14) && this.refloatVersion !== '1.0.0') {
      const config = this.motorConfiguration.slice();
      config[this.motorLayout.diameterOffset + 5] = 20;
      return config;
    }
    if (request[0] === 13) {
      const current = this.motorConfiguration.slice();
      if (this.refloatVersion !== '1.0.0') current[this.motorLayout.diameterOffset + 5] = 20;
      const next = applyWheelDiameterWrite(
        current,
        request,
        this.motorLayout.diameterOffset,
        (this.telemetry?.phase() ?? 'idle') === 'idle' && !this.controls.state.flywheelEnabled
      );
      if (!next) throw new Error('Only an idle diameter-only configuration write is allowed');
      this.motorConfiguration = next;
      return Uint8Array.of(13);
    }
    if (same(36, 101, 0, 2, 0)) return refloatCodecs[this.refloatVersion].infoPayload;
    if (request[0] === 36 && request[1] === 101 && request[2] === 35) return this.controls.alertsResponse(request);
    if (this.telemetry && request[0] === 36 && request[1] === 101 && request[2] !== 0) {
      const sample = this.controls.applyToSample(this.telemetry.next());
      if (this.uartTilt) {
        const held = this.remoteTilt;
        const value = held && performance.now() - held.at < 500 ? held.value : 0;
        sample.remoteInput = value;
        sample.remoteSetpointDeg = value * 5;
      }
      const response = refloatCodecs[this.refloatVersion].respond(request, sample);
      if (response) return this.controls.decorateTelemetry(response.payload);
    } else if (request[0] === 36 && request[1] === 101 && request[2] === 33) {
      const response = refloatCodecs[this.refloatVersion].respond(request, this.controls.applyToSample(idleTelemetry));
      if (response) return this.controls.decorateTelemetry(response.payload);
    }
    if (request[0] === 36 && request[1] === 101) {
      const control = this.controls.apply(request, { rideState: 'idle' });
      if (control.accepted) return control.response;
    }
    if (same(36, 101, 10) || same(36, 101, 10, 4)) {
      const payload = new Uint8Array(55);
      payload.set([36, 101, 10, 3]);
      payload[10] = 1;
      payload[23] = 2;
      payload[24] = 4;
      payload[33] = 128;
      payload[39] = 60;
      payload[40] = 56;
      return payload;
    }
    return this.configuration?.respond(request, true);
  }
}
