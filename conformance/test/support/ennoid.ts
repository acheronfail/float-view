import { readFileSync } from 'node:fs';
import type { BmsConfigurationModel } from '../../fixture/bms-configuration.ts';
import { canonicalCanBms, canonicalDirectBms } from '../../fixture/scenarios.ts';

const ennoid: { hardwareName: string; minor: number; identityHex: string; valuesHex: string }[] = JSON.parse(
  readFileSync(new URL('../../../backends/fixtures/vesc-bms/ennoid.json', import.meta.url), 'utf8')
);

export function ennoidNode(hardwareName: string, minor: number, direct: boolean, settings: BmsConfigurationModel) {
  const packet = ennoid.find((entry) => entry.hardwareName === hardwareName && entry.minor === minor)!;
  return {
    ...(direct ? canonicalDirectBms : canonicalCanBms),
    firmware: { ...canonicalDirectBms.firmware, hardwareName, minor, payload: Buffer.from(packet.identityHex, 'hex') },
    valuesPayload: Buffer.from(packet.valuesHex, 'hex'),
    settings,
  };
}
