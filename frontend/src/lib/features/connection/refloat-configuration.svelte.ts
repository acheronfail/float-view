import type {
  ConfigurationIdentity,
  RefloatConfigurationField,
  RefloatConfigurationWriteBlockReason,
  RefloatEditorDraft,
  RefloatConfigurationIdentity,
  RefloatConfigurationSchemaPage,
  RefloatConfigurationSummary,
  RefloatConfigurationValue,
  RefloatConfigurationValues,
} from '$lib/backend/contract';

export interface RefloatConfigurationBackend<I extends ConfigurationIdentity = RefloatConfigurationIdentity> {
  getRefloatEditorDraft?(deviceId: string): Promise<RefloatEditorDraft | null>;
  setRefloatEditorDraft?(deviceId: string, baseRevision: number, draft: RefloatEditorDraft): Promise<void>;
  openRefloatConfiguration(): Promise<RefloatConfigurationSummary | null>;
  refloatConfigurationSchema(cursor?: string | null): Promise<RefloatConfigurationSchemaPage<I> | null>;
  readRefloatConfiguration(
    source: 'current' | 'default',
    refresh?: boolean
  ): Promise<RefloatConfigurationValues<I> | null>;
  writeRefloatConfiguration(
    identity: I,
    baseRevision: number,
    values: Record<string, RefloatConfigurationValue>
  ): Promise<(RefloatConfigurationValues<I> & { matches?: boolean; changedFields?: string[] }) | null>;
}

export type RefloatConfigurationDiff = {
  name: string;
  label: string;
  before: RefloatConfigurationValue;
  after: RefloatConfigurationValue;
};

export type RefloatConfigurationSection = {
  key: string;
  group: string;
  subgroup: string;
  label: string;
  fields: RefloatConfigurationField[];
};

export function refloatConfigurationSectionKey(group: string, subgroup: string): string {
  return JSON.stringify([group, subgroup]);
}

export function refloatConfigurationFieldLabel(field: RefloatConfigurationField): string {
  return field.name === 'leds.on' || field.name === 'leds.headlights_on'
    ? `${field.label} (persistent startup default)`
    : field.label;
}

export function refloatConfigurationFieldHelp(field: RefloatConfigurationField): string {
  return field.description || field.name;
}

export function resolveRefloatConfigurationSection(
  sections: readonly RefloatConfigurationSection[],
  selectedKey: string
): RefloatConfigurationSection | null {
  return sections.find((section) => section.key === selectedKey) ?? sections[0] ?? null;
}

const writeBlockMessages: Record<RefloatConfigurationWriteBlockReason, string> = {
  reconnecting: 'Wait for the board to reconnect before writing.',
  loading: 'Wait for the Refloat configuration to finish loading.',
  unavailable: 'Configuration is unavailable. Retry loading the configuration.',
  unverifiedFirmware:
    'Float View could not verify safe writing for these settings. Read current values again. If this persists, use supported firmware.',
  readOnly: 'This firmware supports reading only. Connect to a board with supported writable firmware.',
  busy: 'Wait for the current board operation to finish before writing.',
  flywheel: 'Exit flywheel mode, then read current values before writing.',
  imuTimeoutActive: 'Wait for the IMU timeout to clear before writing.',
  imuTimeoutUnconfirmed: 'Wait for the board to confirm IMU timeout status before writing.',
  riding: 'Stop riding and wait for the board to be ready before writing.',
  stateUnknown: 'Wait for live board status before writing.',
  packageNotReady: 'Wait for Refloat to be ready before writing.',
  modeNotNormal: 'Return Refloat to normal mode before writing.',
  currentRequired: 'Read current values before writing.',
};

export class RefloatConfigurationController<I extends ConfigurationIdentity = RefloatConfigurationIdentity> {
  summary = $state<RefloatConfigurationSummary | null>(null);
  pages = $state<RefloatConfigurationSchemaPage<I>[]>([]);
  loaded = $state<RefloatConfigurationValues<I> | null>(null);
  writeReadback = $state<{ matches: boolean; changes: RefloatConfigurationDiff[] } | null>(null);
  draft = $state<Record<string, RefloatConfigurationValue>>({});
  source = $state<'current' | 'default'>('current');
  position = $state<RefloatEditorDraft['position']>({
    sectionKey: '',
    search: '',
    controlsExpanded: false,
    scrollTop: 0,
  });
  inputs = $state<Record<string, string>>({});
  incompatible = $state<RefloatEditorDraft | null>(null);
  restored = $state(false);
  saveError = $state<string | null>(null);
  private checkpointReady = false;
  private fresh = false;
  private queued: { draft: RefloatEditorDraft; revision: number } | null = null;
  private saving: Promise<void> | null = null;
  private lastSaved = '';
  private positionTimer: ReturnType<typeof setTimeout> | null = null;

  get search(): string {
    return this.position.search;
  }
  set search(search: string) {
    this.setPosition({ search, scrollTop: 0 });
  }
  loading = $state(false);
  error = $state<string | null>(null);
  defaultError = $state<string | null>(null);

  constructor(
    private readonly backend: RefloatConfigurationBackend<I>,
    private readonly deviceId = '',
    readonly kind: 'refloat' | 'bms' = 'refloat'
  ) {}

  get identity(): I | null {
    return this.pages[0]?.identity ?? null;
  }

  get fields(): RefloatConfigurationField[] {
    // A firmware can expose one setting in several sections. Edits and diffs
    // still refer to its single serialized field. This temporary index never escapes the getter.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const fields = new Map<string, RefloatConfigurationField>();
    for (const page of this.pages) {
      for (const field of page.fields) {
        if (!fields.has(field.name)) fields.set(field.name, field);
      }
    }
    return [...fields.values()];
  }

  get sections(): RefloatConfigurationSection[] {
    const sections: Array<Omit<RefloatConfigurationSection, 'label'>> = [];
    for (const page of this.pages) {
      const key = refloatConfigurationSectionKey(page.group, page.subgroup);
      const section = sections.find((item) => item.key === key);
      if (section) section.fields.push(...page.fields);
      else sections.push({ key, group: page.group, subgroup: page.subgroup, fields: [...page.fields] });
    }
    return sections.map((section) => ({
      ...section,
      label:
        sections.filter((item) => item.subgroup === section.subgroup).length === 1
          ? section.subgroup
          : `${section.group} · ${section.subgroup}`,
    }));
  }

  filteredSectionFields(section: RefloatConfigurationSection | null): RefloatConfigurationField[] {
    if (!section) return [];
    const query = this.search.trim().toLocaleLowerCase();
    if (!query) return section.fields;
    return section.fields.filter((field) =>
      [section.group, section.subgroup, field.heading ?? '', field.name, field.label, field.description].some((value) =>
        value.toLocaleLowerCase().includes(query)
      )
    );
  }

  get validationErrors(): Record<string, string> {
    return Object.fromEntries(
      this.fields.flatMap((field) => {
        const input = this.inputs[field.name];
        const value = this.draft[field.name];
        const original = this.loaded?.values[field.name];
        if (this.kind === 'bms' && input === undefined && value && original && sameRefloatValue(value, original))
          return [];
        const error =
          input !== undefined && (!input.trim() || !Number.isFinite(Number(input)))
            ? 'Enter a finite number.'
            : input !== undefined && field.type !== 'double' && !Number.isSafeInteger(Number(input))
              ? 'Enter a whole number.'
              : validateRefloatField(field, value);
        return error ? [[field.name, error]] : [];
      })
    );
  }

  get diff(): RefloatConfigurationDiff[] {
    if (!this.loaded) return [];
    return this.fields.flatMap((field) => {
      const before = this.loaded!.values[field.name];
      const after = this.draft[field.name];
      const input = this.inputs[field.name];
      const changedInput = input !== undefined && (!input.trim() || Number(input) !== before?.value);
      return before && after && (!sameRefloatValue(before, after) || changedInput)
        ? [{ name: field.name, label: field.label, before, after }]
        : [];
    });
  }

  get writeUnavailableReason(): string | null {
    const reason = this.summary?.writeBlockReason;
    if (reason)
      return this.kind === 'bms' && reason === 'busy'
        ? 'Wait for the current BMS operation to finish before writing.'
        : writeBlockMessages[reason];
    if (this.incompatible) return 'This draft uses a different firmware or schema. Read current values to replace it.';
    if (this.source !== 'current' && this.kind === 'refloat')
      return 'You are viewing firmware defaults. Read current values before writing.';
    if (!this.fresh || !this.summary?.currentLoaded) return 'Read current values before writing.';
    const invalid = this.validationErrors;
    const names = this.fields.filter((field) => invalid[field.name]).map(refloatConfigurationFieldLabel);
    if (names.length)
      return `Correct ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more settings` : ''} before writing.`;
    if (!this.summary?.writable) return 'Writing is unavailable. Read current values before retrying.';
    return null;
  }

  get canWrite(): boolean {
    return Boolean(
      this.summary?.writable &&
        this.summary.writeBlockReason === null &&
        !this.error &&
        this.summary.currentLoaded &&
        this.fresh &&
        !this.incompatible &&
        (this.source === 'current' || this.kind === 'bms') &&
        this.loaded?.source === 'current' &&
        this.identity &&
        this.diff.length &&
        !Object.keys(this.validationErrors).length
    );
  }

  async open(): Promise<void> {
    if (this.loading) return;
    const local = this.loaded ? this.checkpoint() : null;
    this.loading = true;
    this.error = null;
    try {
      const summary = await this.backend.openRefloatConfiguration();
      if (!summary) throw new Error('Configuration is unavailable');
      this.summary = summary;
      const pages: RefloatConfigurationSchemaPage<I>[] = [];
      let cursor: string | null = null;
      for (let count = 0; count < 64; count += 1) {
        const page = await this.backend.refloatConfigurationSchema(cursor);
        if (!page) throw new Error('Unable to load the configuration schema');
        pages.push(page);
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      if (cursor) throw new Error('Configuration schema page limit exceeded');
      if (!pages.length) throw new Error('Configuration schema is empty');
      this.pages = pages;
      let saved = local;
      if (this.deviceId && this.backend.getRefloatEditorDraft && !saved) {
        try {
          saved = await this.backend.getRefloatEditorDraft(this.deviceId);
          this.checkpointReady = true;
        } catch {
          this.saveError = 'Unable to restore your saved draft. Retry before editing.';
          this.checkpointReady = false;
          return;
        }
      } else this.checkpointReady = true;
      const source = saved?.source ?? (summary.currentLoaded || this.kind === 'bms' ? 'current' : 'default');
      await this.load(source, saved, false);
      if (saved) {
        this.position = structuredClone(saved.position);
        this.restored = true;
      }
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    } finally {
      this.loading = false;
    }
  }

  async load(source: 'current' | 'default', saved: RefloatEditorDraft | null = null, refresh = true): Promise<void> {
    this.loading = true;
    this.error = null;
    this.defaultError = null;
    try {
      const values = await this.backend.readRefloatConfiguration(source, refresh);
      if (!values || !this.identity || !sameRefloatIdentity(values.identity, this.identity)) {
        throw new Error('Configuration identity changed while loading values');
      }
      this.source = source;
      if (this.kind === 'refloat' || source === 'current' || !this.loaded) this.loaded = values;
      this.draft = structuredClone(values.values);
      this.writeReadback = null;
      this.inputs = {};
      this.incompatible = null;
      this.fresh = true;
      this.checkpointReady = true;
      if (saved && !sameRefloatIdentity(saved.identity, this.identity)) {
        this.incompatible = saved;
      } else if (saved) {
        this.draft = structuredClone(saved.values);
        this.inputs = structuredClone(saved.inputs);
      }
      if (!saved) {
        this.restored = false;
        this.capture();
      }
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    } finally {
      this.loading = false;
    }
  }

  prepareRemoteTilt(): boolean {
    if (
      !this.loaded ||
      this.error ||
      !this.fresh ||
      this.source !== 'current' ||
      !this.checkpointReady ||
      this.incompatible ||
      this.diff.length
    ) {
      return false;
    }
    const angle = this.draft.inputtilt_angle_limit;
    const speed = this.draft['remote.max_move_speed'];
    const moveLimit = speed ? 'remote.max_move_speed' : 'remote_throttle_current_max';
    const currentLimit = this.draft[moveLimit];
    if (angle?.type !== 'double' || (currentLimit?.type !== 'double' && currentLimit?.type !== 'integer')) {
      return false;
    }
    const changes: Record<string, RefloatConfigurationValue> = {
      inputtilt_remote_type: { type: 'integer', value: 1 },
      inputtilt_angle_limit: angle.value > 0 && angle.value < 30 ? angle : { type: 'double', value: 5 },
      [moveLimit]: { type: currentLimit.type, value: 0 },
    };
    if (
      Object.entries(changes).some(([name, value]) => {
        const field = this.fields.find((candidate) => candidate.name === name);
        return !field || validateRefloatField(field, value);
      })
    )
      return false;
    this.draft = { ...this.draft, ...changes };
    const inputs = { ...this.inputs };
    for (const name of Object.keys(changes)) delete inputs[name];
    this.inputs = inputs;
    this.capture();
    return true;
  }

  setValue(name: string, value: RefloatConfigurationValue): void {
    if (!this.fields.some((field) => field.name === name)) return;
    this.draft = { ...this.draft, [name]: value };
    const inputs = { ...this.inputs };
    delete inputs[name];
    this.inputs = inputs;
    this.capture();
  }

  async useDefault(name: string): Promise<void> {
    const field = this.fields.find((field) => field.name === name);
    const identity = this.identity;
    const loaded = this.loaded;
    if (!field || !identity || !loaded || this.loading || this.incompatible) return;
    this.loading = true;
    this.defaultError = null;
    try {
      const defaults = await this.backend.readRefloatConfiguration('default', false);
      if (!defaults || !defaults.values[name])
        throw new Error(
          `Could not load the default for ${refloatConfigurationFieldLabel(field)}. Check the connection and try again.`
        );
      if (
        !sameRefloatIdentity(defaults.identity, identity) ||
        this.loaded !== loaded ||
        !this.identity ||
        !sameRefloatIdentity(this.identity, identity) ||
        this.summary?.availability !== 'ready' ||
        (this.source === 'current' && !this.fresh)
      )
        throw new Error('The connection changed while loading the default. Read current values before trying again.');
      this.setValue(name, structuredClone(defaults.values[name]));
    } catch (error) {
      this.defaultError =
        error instanceof Error ? error.message : 'Could not load this default. Check the connection and try again.';
    } finally {
      this.loading = false;
    }
  }

  setNumericInput(name: string, input: string): void {
    const field = this.fields.find((field) => field.name === name);
    if (!field || input.length > 128) return;
    this.inputs = { ...this.inputs, [name]: input };
    const value = Number(input);
    if (input.trim() && Number.isFinite(value) && (field.type === 'double' || Number.isSafeInteger(value)))
      this.draft = { ...this.draft, [name]: { type: field.type === 'double' ? 'double' : 'integer', value } };
    this.capture();
  }

  setPosition(patch: Partial<RefloatEditorDraft['position']>): void {
    this.position = { ...this.position, ...patch };
    if (Object.keys(patch).length === 1 && 'scrollTop' in patch) {
      if (!this.positionTimer) this.positionTimer = setTimeout(() => this.capture(), 100);
    } else this.capture();
  }

  acceptValues(values: RefloatConfigurationValues<I>): void {
    this.loaded = values;
    this.source = values.source;
    this.draft = structuredClone(values.values);
    this.inputs = {};
    this.incompatible = null;
    this.fresh = true;
    this.capture();
  }

  private checkpoint(): RefloatEditorDraft | null {
    if (this.incompatible) return $state.snapshot(this.incompatible);
    const identity: ConfigurationIdentity | null = this.identity;
    if (!this.loaded || identity?.packageName !== 'refloat') return null;
    return $state.snapshot({
      version: 1,
      identity: { ...identity, packageName: 'refloat' as const },
      source: this.source,
      values: this.draft,
      inputs: this.inputs,
      position: this.position,
    });
  }

  capture(): void {
    if (this.positionTimer) {
      clearTimeout(this.positionTimer);
      this.positionTimer = null;
    }
    if (!this.deviceId || !this.loaded || !this.checkpointReady || !this.fresh || this.incompatible) return;
    const draft = this.checkpoint();
    if (!draft) return;
    const encoded = JSON.stringify(draft);
    if (encoded === this.lastSaved && !this.saving) return;
    this.queued = { draft: JSON.parse(encoded) as RefloatEditorDraft, revision: this.loaded.revision };
    if (!this.saving)
      this.saving = this.drain().finally(() => {
        this.saving = null;
        if (this.queued) this.capture();
      });
  }

  private async drain(): Promise<void> {
    while (this.queued) {
      const next = this.queued;
      this.queued = null;
      try {
        await this.backend.setRefloatEditorDraft?.(this.deviceId, next.revision, next.draft);
        this.lastSaved = JSON.stringify(next.draft);
        this.saveError = null;
      } catch {
        this.saveError = 'Unable to save your draft. Keep this screen open and retry.';
      }
    }
  }

  async flush(): Promise<boolean> {
    this.capture();
    while (this.saving) await this.saving;
    return this.saveError === null;
  }

  reconcile(summary: RefloatConfigurationSummary | null): void {
    this.summary = summary;
    const identity = this.identity;
    const valid = Boolean(
      summary &&
        identity &&
        summary.packageVersion === identity.packageVersion &&
        summary.schemaFingerprint === identity.schemaFingerprint &&
        summary.wireSignature === identity.wireSignature &&
        summary.currentLoaded
    );
    if (!valid) this.fresh = false;
    if (
      (summary?.availability === 'ready' || (summary?.availability === 'deferred' && !this.error)) &&
      summary.currentLoaded &&
      !this.fresh &&
      this.loaded &&
      !this.loading
    )
      void this.open();
  }

  async write(): Promise<boolean> {
    const identity = this.identity;
    const loaded = this.loaded;
    if (!identity || !loaded || !this.canWrite) return false;
    this.loading = true;
    try {
      const result = await this.backend.writeRefloatConfiguration(identity, loaded.revision, this.draft);
      if (!result) return false;
      if (!sameRefloatIdentity(identity, result.identity)) return false;
      if (this.kind === 'bms') {
        const changes =
          result.matches === false
            ? this.fields.flatMap((field) => {
                const before = this.draft[field.name];
                const after = result.values[field.name];
                return before && after && result.changedFields?.includes(field.name)
                  ? [{ name: field.name, label: field.label, before, after }]
                  : [];
              })
            : [];
        this.writeReadback = { matches: result.matches === true, changes };
      }
      this.acceptValues(result);
      return true;
    } finally {
      this.loading = false;
    }
  }
}

export function validateRefloatField(
  field: RefloatConfigurationField,
  value: RefloatConfigurationValue | undefined
): string | null {
  if (!value) return 'A value is required.';
  if (
    ((field.type === 'double' && value.type === 'double') ||
      (field.type === 'integer' && value.type === 'integer' && Number.isSafeInteger(value.value))) &&
    Number.isFinite(value.value)
  ) {
    const editor = refloatNumericEditor(field);
    const unit = editor.suffix ? ` ${editor.suffix}` : '';
    if (field.wireMaximum !== null && value.value > field.wireMaximum)
      return `This controller can store at most ${editor.maximum}${unit}. Enter this value or lower.`;
    if (field.wireMinimum !== null && value.value < field.wireMinimum)
      return `This controller can store at least ${editor.minimum}${unit}. Enter this value or higher.`;
  }
  if (field.type === 'double') {
    if (value.type !== 'double' || !Number.isFinite(value.value)) return 'Enter a finite number.';
    if (field.minimum !== null && value.value < field.minimum) return `Minimum ${refloatNumericEditor(field).minimum}.`;
    if (field.maximum !== null && value.value > field.maximum) return `Maximum ${refloatNumericEditor(field).maximum}.`;
  } else if (['integer', 'enum', 'bitfield'].includes(field.type)) {
    if (value.type !== 'integer' || !Number.isSafeInteger(value.value)) return 'Enter a whole number.';
    if (field.minimum !== null && value.value < field.minimum) return `Minimum ${refloatNumericEditor(field).minimum}.`;
    if (field.maximum !== null && value.value > field.maximum) return `Maximum ${refloatNumericEditor(field).maximum}.`;
    if (field.type === 'enum' && (value.value < 0 || value.value >= field.choices.length))
      return 'Choose a listed value.';
  } else if (field.type === 'boolean' && value.type !== 'boolean') return 'Choose on or off.';
  else if (
    field.type === 'string' &&
    (value.type !== 'string' || new TextEncoder().encode(value.value).length > (field.maxStringBytes ?? 4_096))
  ) {
    return 'Text is too long.';
  }
  return null;
}

export function sameRefloatValue(left: RefloatConfigurationValue, right: RefloatConfigurationValue): boolean {
  return left.type === right.type && left.value === right.value;
}

export function sameRefloatIdentity(left: ConfigurationIdentity, right: ConfigurationIdentity): boolean {
  return (
    left.packageName === right.packageName &&
    left.packageVersion === right.packageVersion &&
    left.schemaFingerprint === right.schemaFingerprint &&
    left.wireSignature === right.wireSignature &&
    (left.packageName !== 'bms' ||
      (right.packageName === 'bms' && left.connectionGeneration === right.connectionGeneration))
  );
}

/** VESC Tool mobile editor units; wire values and persisted drafts stay canonical. */
export function refloatNumericEditor(field: RefloatConfigurationField) {
  const maximum = Math.max(Math.abs(field.minimum ?? 0), Math.abs(field.maximum ?? 0));
  const scale = field.editAsPercentage ? 100 / maximum : field.editorScale;
  const precision = field.editAsPercentage ? 0 : field.precision;
  const factor = 10 ** (precision ?? 0);
  // Offer corrections that remain inside the encoding range after editor rounding.
  const wireMinimum = field.wireMinimum === null ? null : Math.ceil(field.wireMinimum * scale * factor) / factor;
  const wireMaximum = field.wireMaximum === null ? null : Math.floor(field.wireMaximum * scale * factor) / factor;
  const minimum = Math.max(field.minimum === null ? -Infinity : field.minimum * scale, wireMinimum ?? -Infinity);
  const upper = Math.min(field.maximum === null ? Infinity : field.maximum * scale, wireMaximum ?? Infinity);
  return {
    scale,
    minimum: Number.isFinite(minimum)
      ? precision === null
        ? minimum
        : Math.ceil(minimum * factor) / factor
      : undefined,
    maximum: Number.isFinite(upper) ? (precision === null ? upper : Math.floor(upper * factor) / factor) : undefined,
    wireMinimum,
    wireMaximum,
    precision,
    step: field.editAsPercentage ? 1 : (field.step ?? (field.type === 'double' ? 'any' : 1)),
    suffix: field.editAsPercentage ? '%' : field.suffix.trim(),
  };
}

export function refloatNumericText(field: RefloatConfigurationField, value: number): string {
  const editor = refloatNumericEditor(field);
  const displayed = value * editor.scale;
  if (
    editor.precision === null ||
    (editor.minimum !== undefined && displayed < editor.minimum) ||
    (editor.maximum !== undefined && displayed > editor.maximum)
  )
    return String(displayed);
  const factor = 10 ** editor.precision;
  return (Math.round(displayed * factor) / factor).toFixed(editor.precision);
}

/** Convert displayed input to the existing canonical input-text storage format. */
export function refloatNumericInput(field: RefloatConfigurationField, input: string): string {
  const number = Number(input);
  if (!input.trim() || !Number.isFinite(number)) return input;
  const editor = refloatNumericEditor(field);
  let normalized = number;
  // Keep invalid values invalid instead of rounding them into the allowed range.
  if (
    (field.minimum === null || number / editor.scale >= field.minimum) &&
    (field.maximum === null || number / editor.scale <= field.maximum) &&
    editor.precision !== null
  ) {
    const factor = 10 ** editor.precision;
    normalized = Math.round(number * factor) / factor;
  }
  return String(normalized / editor.scale);
}

export function formatRefloatValue(value: RefloatConfigurationValue, field?: RefloatConfigurationField): string {
  if (value.type === 'boolean') return value.value ? 'On' : 'Off';
  if (value.type === 'integer' && field?.type === 'bitfield' && field.choices.length === 8) {
    return field.choices.filter((_, index) => value.value & (1 << index)).join(', ') || 'None';
  }
  if (value.type === 'integer' && field?.type === 'enum') return field.choices[value.value] ?? String(value.value);
  if (field && (value.type === 'double' || value.type === 'integer')) {
    const suffix = refloatNumericEditor(field).suffix;
    return `${refloatNumericText(field, value.value)}${suffix ? ` ${suffix}` : ''}`;
  }
  return String(value.value);
}
