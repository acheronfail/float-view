<script lang="ts">
  import { backendState } from '$lib/backend/state.svelte';
  import {
    announcementTemperatureRanges,
    defaultAnnouncements,
    type AnnouncementSettings,
  } from '$lib/backend/contract';
  import { temperatureInUnits } from '$lib/features/measurements/format';
  import { activateFromPointer, activateFromKeyboardOrAssistiveClick } from '$lib/ui/activation';
  import OnOffSetting from './OnOffSetting.svelte';
  import PressButton from '$lib/ui/PressButton.svelte';
  import SectionTitle from '$lib/ui/SectionTitle.svelte';

  let draft = $state<AnnouncementSettings>({ ...defaultAnnouncements });
  let dirty = $state(false);
  let saving = $state(false);
  let testing = $state(false);
  let openingVoiceSettings = $state(false);
  const saveError = 'Couldn’t save ride alerts. Your edits are still here. Try again.';
  let message = $state('');
  type NumericField = 'speedThresholdKph' | 'loadThresholdPercent' | 'repeatIntervalSeconds' | 'footpadDelaySeconds';
  const numericFields: NumericField[] = [
    'speedThresholdKph',
    'loadThresholdPercent',
    'repeatIntervalSeconds',
    'footpadDelaySeconds',
  ];
  let validated = $state<Partial<Record<NumericField, boolean>>>({});
  let editVersion = 0;
  let submittedVersion = -1;
  let queuedSave: { value: AnnouncementSettings; version: number } | null = null;
  let savePromise: Promise<boolean> | null = null;
  const settings = $derived(backendState.settings);
  const notification = $derived(backendState.snapshot?.permissions.find((row) => row.permission === 'notifications'));
  const audio = $derived(backendState.snapshot?.announcementAudio);
  const imperial = $derived(settings?.unitPreferences.speed === 'imperial');
  const temperatureUnits = $derived(settings?.unitPreferences.temperature ?? 'metric');
  const alertTypes = [
    { field: 'speedEnabled', label: 'Speed', description: 'Get an alert above your chosen speed.' },
    {
      field: 'loadEnabled',
      label: 'Load',
      description: 'Get the highest reading above your threshold from duty cycle, motor load or battery load.',
    },
    {
      field: 'footpadEnabled',
      label: 'Footpad',
      description: 'Get an alert when one or both sides lose contact while riding.',
    },
    {
      field: 'temperatureEnabled',
      label: 'Temperature',
      description: 'Warn when battery cells or components get too hot while riding. Repeats at most once a minute.',
    },
    {
      field: 'batteryChargeEnabled',
      label: 'Battery voltage',
      description:
        'Warn when voltage approaches either limit set in Refloat while riding. Each warning repeats at most once a minute.',
    },
  ] as const;
  const temperatureThresholds = [
    { field: 'batteryTemperatureThresholdC', label: 'Battery cell threshold' },
    { field: 'componentTemperatureThresholdC', label: 'Controller, motor and BMS circuitry threshold' },
  ] as const;
  function temperatureLabel(celsius: number) {
    const value = Number(temperatureInUnits(celsius, temperatureUnits).toFixed(1));
    return `${value} ${temperatureUnits === 'imperial' ? '°F' : '°C'}`;
  }
  const factor = $derived(imperial ? 0.621371192237334 : 1);
  const inputClass = 'mt-1 block w-full rounded-lg border bg-elevated px-3 py-2 text-foreground';
  const fieldErrors = $derived({
    footpadDelaySeconds:
      Number.isInteger(draft.footpadDelaySeconds) && draft.footpadDelaySeconds >= 1 && draft.footpadDelaySeconds <= 5
        ? ''
        : 'Choose a whole number from 1 to 5 seconds.',
    speedThresholdKph:
      Number.isFinite(draft.speedThresholdKph) &&
      draft.speedThresholdKph * factor >= 0.001 &&
      draft.speedThresholdKph <= 200
        ? ''
        : `Enter a speed from 0.001 to ${Number((200 * factor).toFixed(3))} ${imperial ? 'mph' : 'km/h'}.`,
    loadThresholdPercent:
      Number.isFinite(draft.loadThresholdPercent) &&
      draft.loadThresholdPercent >= 0.001 &&
      draft.loadThresholdPercent <= 100
        ? ''
        : 'Enter a load from 0.001 to 100%.',
    repeatIntervalSeconds:
      Number.isInteger(draft.repeatIntervalSeconds) &&
      draft.repeatIntervalSeconds >= 1 &&
      draft.repeatIntervalSeconds <= 60
        ? ''
        : 'Enter a whole number from 1 to 60 seconds.',
  });
  const speedError = $derived(validated.speedThresholdKph ? fieldErrors.speedThresholdKph : '');
  const loadError = $derived(validated.loadThresholdPercent ? fieldErrors.loadThresholdPercent : '');
  const intervalError = $derived(validated.repeatIntervalSeconds ? fieldErrors.repeatIntervalSeconds : '');
  function commit(field: NumericField) {
    validated[field] = Boolean(fieldErrors[field]);
    void save();
  }

  $effect(() => {
    if (!dirty && settings) draft = { ...settings.announcements };
  });
  function edit(patch: Partial<AnnouncementSettings>) {
    draft = { ...draft, ...patch };
    dirty = true;
    editVersion++;
    message = '';
  }
  function change(patch: Partial<AnnouncementSettings>) {
    edit(patch);
    void save();
  }
  function save(): Promise<boolean> {
    const invalid = numericFields.filter((field) => fieldErrors[field]);
    if (invalid.length) {
      for (const field of invalid) validated[field] = true;
      message = 'Correct the highlighted values to save your changes.';
      return Promise.resolve(false);
    }
    if (!dirty) return savePromise ?? Promise.resolve(true);
    // Change and blur can commit the same edit; serialize saves without losing newer edits.
    if (savePromise && submittedVersion === editVersion) return savePromise;
    submittedVersion = editVersion;
    queuedSave = { value: { ...draft }, version: editVersion };
    if (savePromise) return savePromise;
    saving = true;
    savePromise = (async () => {
      while (queuedSave) {
        const next = queuedSave;
        queuedSave = null;
        const accepted = await backendState.updateSessionSettings({ announcements: next.value });
        if (!accepted) {
          queuedSave = null;
          message = saveError;
          return false;
        }
        if (next.version === editVersion) dirty = false;
      }
      message = '';
      return true;
    })().finally(() => {
      saving = false;
      savePromise = null;
      submittedVersion = -1;
    });
    return savePromise;
  }
  async function openVoiceSettings() {
    if (openingVoiceSettings || saving || testing) return;
    openingVoiceSettings = true;
    message = '';
    try {
      await backendState.openVoiceSettings();
      message = 'Settings opened. Choose and fully download an offline English voice, then return here to test it.';
    } catch {
      message = 'Could not open voice settings. Open text-to-speech settings on your device and try again.';
    } finally {
      openingVoiceSettings = false;
    }
  }
  async function test(kind: 'speed' | 'load' | 'combined') {
    if (testing || openingVoiceSettings) return;
    testing = true;
    message = '';
    try {
      if (!(await save())) return;
      const { outcome } = await backendState.testAnnouncement(kind);
      message =
        outcome === 'finished'
          ? settings?.announcements.volumePercent === 0
            ? 'Test finished silently: announcement volume is muted.'
            : 'Test finished.'
          : outcome === 'interrupted'
            ? 'Test was interrupted.'
            : 'Audio is unavailable. Try again when other audio or calls have finished.';
    } catch {
      message = 'Could not play the test. Wait for any current announcement to finish and try again.';
    } finally {
      testing = false;
    }
  }
</script>

<div>
  <form
    novalidate
    onsubmit={(event) => {
      event.preventDefault();
      void save();
    }}
    class="space-y-6 text-sm"
  >
    <section aria-label="Delivery" class="space-y-4">
      <SectionTitle title="Delivery" />
      <div>
        <OnOffSetting
          inline
          label="Spoken alerts"
          checked={draft.speechEnabled}
          onchange={(speechEnabled) => change({ speechEnabled })}
        />
        <p class="mt-1 text-xs leading-5 text-muted">
          {draft.speechEnabled && draft.volumePercent === 0
            ? 'Muted. Turn up the volume under Speech to hear alerts.'
            : 'Hear alerts through your device or headphones.'}
        </p>
      </div>
      <div>
        <OnOffSetting
          inline
          label="Notifications"
          checked={draft.notificationsEnabled}
          onchange={(notificationsEnabled) => change({ notificationsEnabled })}
        />
        <p class="mt-1 text-xs leading-5 text-muted">
          Show ride alerts on your device. Battery and temperature warnings each update in place.
        </p>
        {#if draft.notificationsEnabled && notification && ((notification.status !== 'granted' && notification.status !== 'limited') || notification.alertChannelEnabled === false)}
          <div class="mt-2 space-y-2 rounded-xl border border-outline bg-elevated p-3 text-sm">
            <p role="status">
              {#if notification.status === 'restricted'}
                Your device restricts notifications.
              {:else if notification.status === 'unavailable'}
                Couldn’t check notification access. Check your device settings.
              {:else if notification.status === 'notDetermined'}
                Allow notifications to see ride alerts on this device.
              {:else if notification.alertChannelEnabled === false}
                Turn on Ride alerts in Float View’s notification settings.
              {:else}
                Notifications are blocked. Allow notifications for Float View in your device settings.
              {/if}
            </p>
            {#if notification.action}
              {@const row = notification}
              {@const request = row.status === 'notDetermined' && row.action === 'requestPermission'}
              <PressButton
                class="min-h-11 touch-manipulation rounded-lg border border-outline bg-surface px-3 font-medium disabled:opacity-50"
                disabled={saving ||
                  backendState.status !== 'connected' ||
                  backendState.permissionBusy ||
                  backendState.snapshot?.permissions.some((p) => p.pending)}
                onactivate={() => backendState.recoverPermission(request ? row : { ...row, action: 'openSettings' })}
                >{request ? 'Request access' : 'Open settings'}</PressButton
              >
              {#if backendState.permissionError}<p role="alert" class="text-danger">
                  {backendState.permissionError}
                </p>{/if}
            {/if}
          </div>
        {/if}
      </div>
      {#if !draft.speechEnabled && !draft.notificationsEnabled}
        <div role="status" class="rounded-xl border border-outline bg-elevated p-3">
          <p class="font-semibold">Log only</p>
          <p class="mt-1 text-sm text-muted">
            You’ll still see alerts in Live → Alert log. Speech and notifications are off.
          </p>
        </div>
      {:else}
        <p class="text-xs leading-5 text-muted">Review missed alerts in Live → Alert log.</p>
      {/if}
    </section>
    <section aria-label="Alert types" class="space-y-4">
      <SectionTitle title="Alert types" />
      {#each alertTypes as { field, label, description } (field)}
        <div class="space-y-3 pb-4 last:pb-0">
          <div>
            <OnOffSetting inline {label} checked={draft[field]} onchange={(value) => change({ [field]: value })} />
            <p class="mt-2 text-xs leading-5 text-muted">{description}</p>
          </div>
          {#if draft[field] || (field === 'speedEnabled' && dirty && validated.speedThresholdKph) || (field === 'loadEnabled' && dirty && validated.loadThresholdPercent)}
            {#if field === 'speedEnabled'}
              <div>
                <label class="block"
                  >Speed threshold ({imperial ? 'mph' : 'km/h'})
                  <input
                    class={`${inputClass} ${speedError ? 'border-danger' : 'border-outline'}`}
                    aria-invalid={speedError ? 'true' : undefined}
                    aria-describedby={speedError ? 'announcement-speed-error' : undefined}
                    type="number"
                    inputmode="decimal"
                    required
                    min="0.001"
                    max={200 * factor}
                    step="any"
                    value={Number((draft.speedThresholdKph * factor).toFixed(3))}
                    oninput={(e) => edit({ speedThresholdKph: e.currentTarget.valueAsNumber / factor })}
                    onchange={() => commit('speedThresholdKph')}
                    onblur={() => commit('speedThresholdKph')}
                  />
                </label>
                {#if speedError}
                  <p id="announcement-speed-error" role="alert" class="mt-1 text-xs text-danger">{speedError}</p>
                {/if}
              </div>
            {:else if field === 'loadEnabled'}
              <div>
                <label class="block"
                  >Load threshold (%)
                  <input
                    class={`${inputClass} ${loadError ? 'border-danger' : 'border-outline'}`}
                    aria-invalid={loadError ? 'true' : undefined}
                    aria-describedby={loadError ? 'announcement-load-error' : undefined}
                    type="number"
                    inputmode="decimal"
                    required
                    min="0.001"
                    max="100"
                    step="any"
                    value={draft.loadThresholdPercent}
                    oninput={(e) => edit({ loadThresholdPercent: e.currentTarget.valueAsNumber })}
                    onchange={() => commit('loadThresholdPercent')}
                    onblur={() => commit('loadThresholdPercent')}
                  />
                </label>
                {#if loadError}
                  <p id="announcement-load-error" role="alert" class="mt-1 text-xs text-danger">{loadError}</p>
                {/if}
              </div>
            {:else if field === 'temperatureEnabled'}
              {#each temperatureThresholds as { field: threshold, label } (threshold)}
                {@const { min, max } = announcementTemperatureRanges[threshold]}
                {@const selected = temperatureLabel(draft[threshold])}
                <label class="block">
                  {label}: {selected}
                  <input
                    aria-label={label}
                    aria-valuetext={selected}
                    class="mt-2 w-full touch-pan-y"
                    type="range"
                    {min}
                    {max}
                    step="1"
                    value={draft[threshold]}
                    oninput={(e) => edit({ [threshold]: e.currentTarget.valueAsNumber })}
                    onpointerup={(e) => {
                      if (e.isPrimary && e.button === 0) void save();
                    }}
                    onchange={() => void save()}
                    onblur={() => void save()}
                  />
                  <span class="flex justify-between text-xs text-muted" aria-hidden="true">
                    <span>{temperatureLabel(min)}</span>
                    <span>{temperatureLabel(max)}</span>
                  </span>
                </label>
              {/each}
            {:else if field === 'footpadEnabled'}
              <label class="block">
                Footpad delay: {draft.footpadDelaySeconds}
                {draft.footpadDelaySeconds === 1 ? 'second' : 'seconds'}
                <input
                  aria-label="Footpad delay"
                  aria-valuetext={`${draft.footpadDelaySeconds} seconds`}
                  aria-describedby="announcement-footpad-description"
                  class="mt-2 w-full touch-pan-y"
                  type="range"
                  min="1"
                  max="5"
                  step="1"
                  value={draft.footpadDelaySeconds}
                  oninput={(e) => edit({ footpadDelaySeconds: e.currentTarget.valueAsNumber })}
                  onpointerup={(e) => {
                    if (e.isPrimary && e.button === 0) commit('footpadDelaySeconds');
                  }}
                  onchange={() => commit('footpadDelaySeconds')}
                  onblur={() => commit('footpadDelaySeconds')}
                />
                <span id="announcement-footpad-description" class="text-xs text-muted">
                  Only above {imperial ? '3 mph' : '5 km/h'}, after the selected delay.
                </span>
              </label>
            {/if}
          {/if}
        </div>
      {/each}
    </section>
    <section class="space-y-4">
      <SectionTitle title="Timing" />
      <div>
        <label class="block"
          >Repeat every (seconds)
          <input
            class={`${inputClass} ${intervalError ? 'border-danger' : 'border-outline'}`}
            aria-invalid={intervalError ? 'true' : undefined}
            aria-describedby={`announcement-repeat-help${intervalError ? ' announcement-interval-error' : ''}`}
            type="number"
            inputmode="numeric"
            required
            min="1"
            max="60"
            step="1"
            value={draft.repeatIntervalSeconds}
            oninput={(e) => edit({ repeatIntervalSeconds: e.currentTarget.valueAsNumber })}
            onchange={() => commit('repeatIntervalSeconds')}
            onblur={() => commit('repeatIntervalSeconds')}
          />
        </label>
        <p id="announcement-repeat-help" class="mt-1 text-xs text-muted">Applies to speed, load and footpad alerts.</p>
        {#if intervalError}
          <p id="announcement-interval-error" role="alert" class="mt-1 text-xs text-danger">{intervalError}</p>
        {/if}
      </div>
    </section>
    {#if draft.speechEnabled}
      <section class="space-y-4">
        <SectionTitle title="Speech" />
        <label class="block"
          >Announcement volume: {draft.volumePercent}%{draft.volumePercent === 0 ? ' (muted)' : ''}
          <input
            class="mt-2 w-full touch-pan-y"
            aria-label="Announcement volume"
            type="range"
            min="0"
            max="100"
            step="1"
            value={draft.volumePercent}
            oninput={(e) => edit({ volumePercent: e.currentTarget.valueAsNumber })}
            onchange={() => void save()}
            onblur={() => void save()}
          />
          <span class="text-xs text-muted">
            Relative to your {backendState.platform === 'ios' || backendState.platform === 'android'
              ? "phone's"
              : backendState.platform === 'macos'
                ? "computer's"
                : "device's"} current volume.
          </span>
        </label>
        {#if backendState.platform === 'ios'}
          <p class="text-xs text-muted">
            Too quiet at 100%? Tap a test button below, then press your iPhone's volume buttons while the voice is
            speaking. This adjusts the volume used by announcements and Siri, separately from music and ringer volume.
          </p>
        {/if}
        {#if audio?.loweringControl === 'adjustable'}
          <div>
            <OnOffSetting
              label="Lower other audio while speaking"
              checked={draft.lowerOtherAudio}
              onchange={(value) => change({ lowerOtherAudio: value })}
            />
            <p class="mt-1 text-xs text-muted">
              Temporarily makes music and other audio quieter during announcements. Some apps may pause instead.
            </p>
          </div>
        {/if}
      </section>
      {#if backendState.platform === 'ios' || audio?.voiceSettingsAvailable || audio?.reason === 'no_offline_voice'}
        <section class="space-y-4" aria-label="Announcement voice">
          <SectionTitle title="Announcement voice" />
          {#if audio?.voiceSettingsAvailable}
            <div>
              <button
                type="button"
                class="min-h-11 touch-manipulation rounded border border-outline px-3 py-2 disabled:opacity-50"
                disabled={openingVoiceSettings || testing || saving}
                onpointerdown={(e) => activateFromPointer(e, () => void openVoiceSettings())}
                onclick={(e) => activateFromKeyboardOrAssistiveClick(e, () => void openVoiceSettings())}
                >{openingVoiceSettings ? 'Opening…' : 'Voice settings'}</button
              >
              <p class="mt-1 text-xs text-muted">
                Choose a speech engine or preferred offline English voice in your device's text-to-speech settings.
                Fully download the voice before testing.
              </p>
            </div>
          {/if}
          {#if backendState.platform === 'ios'}
            <p class="text-xs text-muted">
              On iPhone: Settings → Accessibility → Spoken Content (Read &amp; Speak) → Voices → English. Choose a voice
              and tap its cloud icon to download it on Wi-Fi.
            </p>
          {/if}
          {#if backendState.platform !== 'ios' && !audio?.voiceSettingsAvailable && audio?.reason === 'no_offline_voice'}
            <p class="text-xs text-muted">
              Install an offline English voice in your device's speech settings, then return here to test it.
            </p>
          {/if}
        </section>
      {/if}
      <section class="space-y-4">
        <SectionTitle title="Test speech" />
        <div class="flex flex-wrap gap-2">
          {#each ['speed', 'load', 'combined'] as name (name)}
            {@const kind = name as 'speed' | 'load' | 'combined'}
            <button
              type="button"
              class="min-h-11 touch-manipulation rounded border border-outline px-3 py-2 disabled:opacity-50"
              disabled={testing || openingVoiceSettings}
              onpointerdown={(e) => activateFromPointer(e, () => void test(kind))}
              onclick={(e) => activateFromKeyboardOrAssistiveClick(e, () => void test(kind))}>Test {name}</button
            >
          {/each}
        </div>
        <p class="text-xs text-muted">
          {audio?.status === 'ready'
            ? 'Speech ready.'
            : audio?.status === 'initializing'
              ? 'Preparing speech…'
              : audio?.reason === 'no_offline_voice'
                ? 'No offline voice is available.'
                : 'Speech is currently unavailable.'} Tests use your saved settings.
        </p>
      </section>
    {/if}
    <div class="space-y-2">
      <p role="status" aria-live="polite">{testing ? 'Playing test…' : saving ? 'Saving…' : message}</p>
      {#if dirty && message === saveError}
        <button
          type="button"
          class="min-h-11 touch-manipulation rounded border border-outline px-3 py-2 disabled:opacity-50"
          disabled={saving || openingVoiceSettings || testing}
          onpointerdown={(e) => activateFromPointer(e, () => void save())}
          onclick={(e) => activateFromKeyboardOrAssistiveClick(e, () => void save())}>Retry saving</button
        >
      {/if}
    </div>
  </form>
</div>
