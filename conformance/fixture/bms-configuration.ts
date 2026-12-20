import { readFileSync } from 'node:fs';
import type { RefloatConfigurationField, RefloatConfigurationValue } from '../../frontend/src/lib/backend/contract.ts';

type Firmware = '6.00' | '6.06';
interface WireFixture {
  fingerprint: string;
  signature: number;
  schema: string;
  current: string;
  defaults: string;
  write: string;
  ack: string;
  fieldOrder: string[];
  wireWidths: number[];
  pages?: { group: string; subgroup: string; fields: RefloatConfigurationField[] }[];
}
interface Fixture extends WireFixture {
  pages: NonNullable<WireFixture['pages']>;
  currentValues: Record<string, RefloatConfigurationValue>;
  defaultValues: Record<string, RefloatConfigurationValue>;
}

export const bmsConfigurationFixtures: Record<Firmware, Fixture> = JSON.parse(
  readFileSync(new URL('../../backends/fixtures/vesc-bms/configuration.json', import.meta.url), 'utf8')
);

export const ennoidSettings: Record<string, WireFixture> = JSON.parse(
  readFileSync(new URL('../../backends/fixtures/vesc-bms/ennoid-configuration.json', import.meta.url), 'utf8')
);

/** Opt-in for the standalone simulator. Board BMS fixtures still reject configuration. */
export class BmsConfigurationModel {
  private readonly fixture: WireFixture;
  private readonly schema: Uint8Array;
  private readonly defaults: Uint8Array;
  private readonly stringLimits: Map<string, number>;
  private current: Uint8Array;
  writes = 0;
  readbackOverride?: Uint8Array;
  writeMode: 'apply' | 'ignore' | 'dropAck' | 'refuse' = 'apply';

  constructor(version: Firmware | WireFixture) {
    const fixture = typeof version === 'string' ? bmsConfigurationFixtures[version] : version;
    this.fixture = fixture;
    this.schema = Buffer.from(this.fixture.schema, 'base64');
    this.defaults = Buffer.from(this.fixture.defaults, 'hex');
    this.current = Buffer.from(this.fixture.current, 'hex');
    this.stringLimits = new Map(
      (fixture.pages ?? []).flatMap((page) =>
        page.fields.flatMap((field) => (field.maxStringBytes === undefined ? [] : [[field.name, field.maxStringBytes]]))
      )
    );
  }

  respond(payload: Uint8Array): Uint8Array | undefined {
    const command = payload[0];
    if (payload[1] !== 0) throw new Error('Unsupported BMS configuration slot');
    if (command === 92 && payload.length === 10) {
      const request = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
      const size = request.getInt32(2);
      const offset = request.getInt32(6);
      if (size < 1 || size > 400 || offset < 0 || offset + size > this.schema.length)
        throw new Error('Invalid BMS schema range');
      const reply = Buffer.alloc(10 + size);
      reply[0] = command;
      reply.writeUInt32BE(this.schema.length, 2);
      reply.writeUInt32BE(offset, 6);
      reply.set(this.schema.subarray(offset, offset + size), 10);
      return reply;
    }
    if ((command === 93 || command === 94) && payload.length === 2)
      return Uint8Array.of(command, 0, ...(command === 93 ? this.current : this.defaults));
    if (command !== 95 || !this.validValues(payload.subarray(2))) throw new Error('Invalid BMS configuration request');
    this.writes++;
    if (this.writeMode === 'refuse') return undefined;
    if (this.writeMode !== 'ignore') this.current = this.readbackOverride ?? payload.slice(2);
    return this.writeMode === 'dropAck' ? undefined : Buffer.from(this.fixture.ack, 'hex');
  }

  private validValues(values: Uint8Array): boolean {
    if (values.length < 4 || values.length > 1024 || Buffer.from(values).readUInt32BE() !== this.fixture.signature)
      return false;
    let offset = 4;
    for (const [index, name] of this.fixture.fieldOrder.entries()) {
      const width = this.fixture.wireWidths[index];
      if (width === undefined) return false;
      if (width > 0) offset += width;
      else {
        const end = values.indexOf(0, offset);
        if (end < 0 || end - offset > (this.stringLimits.get(name) ?? -1)) return false;
        offset = end + 1;
      }
      if (offset > values.length) return false;
    }
    return offset === values.length;
  }
}
