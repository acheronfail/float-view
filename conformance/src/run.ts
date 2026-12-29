import { directTarget, makeDirectTarget } from '../targets/direct.ts';
import { configuredRefloatCodecs } from '../fixture/refloat.ts';
import { InteractiveTelemetrySource } from '../fixture/telemetry.ts';
import {
  runConformance,
  runStartupConformance,
  runBoardExportConformance,
  runAnnouncementsConformance,
  runConnectionContextConformance,
  runAutoConnectConformance,
  runDiagnosticsConformance,
  runRideContinuityConformance,
  runRefloatReleaseConformance,
} from './suite.ts';
import { externalTarget } from '../targets/external.ts';
import { mockTarget } from '../targets/mock.ts';
import { windowsDesktopTarget, windowsPhysicalTarget } from '../targets/windows.ts';
import { linuxPhysicalTarget, linuxDesktopTarget } from '../targets/linux.ts';
import { macosTarget } from '../targets/macos.ts';
import { iosTarget } from '../targets/ios.ts';
import { androidTarget } from '../targets/android.ts';
import { androidPhysicalTarget } from '../targets/android.ts';
import { iosPhysicalTarget } from '../targets/ios.ts';
import { macosPhysicalTarget } from '../targets/macos.ts';
import { runPhysicalConformance } from './physical.ts';

const name = process.argv[2] ?? 'mock';
if (name === 'physical') {
  const platform = process.argv[3];
  const fixture = process.argv[4];
  const targetId = process.argv[5];
  if (
    !fixture ||
    !platform ||
    !['android', 'ios', 'macos', 'windows', 'windows-desktop', 'linux', 'linux-desktop'].includes(platform)
  ) {
    throw new Error(
      'Usage: run.ts physical android|ios|macos|windows|windows-desktop|linux|linux-desktop <fixture-port> [device-id]'
    );
  }
  const target =
    platform === 'android'
      ? androidPhysicalTarget(requiredTarget(targetId, 'Android ADB serial'))
      : platform === 'ios'
        ? iosPhysicalTarget(requiredTarget(targetId, 'iOS device ID'))
        : platform === 'linux'
          ? linuxPhysicalTarget
          : platform === 'linux-desktop'
            ? linuxDesktopTarget
            : platform === 'windows'
              ? windowsPhysicalTarget
              : platform === 'windows-desktop'
                ? windowsDesktopTarget
                : macosPhysicalTarget;
  const result = await runPhysicalConformance(target, fixture);
  console.log(
    `Physical conformance passed: ${result.target} scenarios=${result.scenarios.map((item) => item.scenario).join(',')}`
  );
  process.exit(0);
}
const refloatRelease = Object.values(configuredRefloatCodecs).find(
  (codec) => codec.version === process.env.FLOAT_VIEW_FIXTURE_REFLOAT
);
const target =
  name === 'direct'
    ? refloatRelease
      ? makeDirectTarget({
          telemetry: new InteractiveTelemetrySource(),
          refloatVersion: refloatRelease.version,
          onSpeech: () => {},
        })
      : directTarget
    : name === 'mock'
      ? mockTarget
      : name === 'macos'
        ? macosTarget
        : name === 'ios'
          ? iosTarget
          : name === 'android'
            ? androidTarget
            : externalTarget(name, `FLOAT_VIEW_${name.toUpperCase()}_WS_URL`);
const result = await (
  process.env.FLOAT_VIEW_CONFORMANCE_SCENARIOS === 'startup'
    ? runStartupConformance
    : ['board-export', 'app-transfer'].includes(process.env.FLOAT_VIEW_CONFORMANCE_SCENARIOS ?? '')
      ? runBoardExportConformance
      : process.env.FLOAT_VIEW_CONFORMANCE_SCENARIOS === 'announcements'
        ? runAnnouncementsConformance
        : ['refloat-beta2', 'refloat-beta3', 'refloat-stable'].includes(
              process.env.FLOAT_VIEW_CONFORMANCE_SCENARIOS ?? ''
            )
          ? () => runRefloatReleaseConformance(target, refloatRelease)
          : process.env.FLOAT_VIEW_CONFORMANCE_SCENARIOS === 'connection-context'
            ? runConnectionContextConformance
            : process.env.FLOAT_VIEW_CONFORMANCE_SCENARIOS === 'ride-continuity'
              ? runRideContinuityConformance
              : process.env.FLOAT_VIEW_CONFORMANCE_SCENARIOS === 'diagnostics'
                ? runDiagnosticsConformance
                : process.env.FLOAT_VIEW_CONFORMANCE_SCENARIOS === 'auto-connect'
                  ? runAutoConnectConformance
                  : runConformance
)(target);
console.log(`Conformance passed: ${result.target} revision=${result.revision}`);

function requiredTarget(value: string | undefined, label: string) {
  if (!value) throw new Error(`${label} is required`);
  return value;
}
