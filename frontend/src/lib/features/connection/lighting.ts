import {
  dashboardCatalog,
  dashboardControls,
  type DashboardControl,
  type ActiveConnection,
  type LiveWidgetField,
} from '$lib/backend/contract';
export type LightingControl = DashboardControl;
export function isLighting(field: LiveWidgetField): field is LightingControl {
  return dashboardControls.some((control) => control === field);
}
export function exampleLightingBox(checked: boolean) {
  return { checked, pending: false, disabled: false, status: checked ? 'On' : 'Off' };
}
export function lightingMenuActions(connection: ActiveConnection) {
  if (!connection.refloatControls?.lightingAvailable || connection.refloatControls.status === 'unavailable') return [];
  return dashboardControls.toReversed().map((control) => ({
    control,
    label: dashboardCatalog.slots[control].name,
    ...lightingBox(connection, control),
  }));
}
export function lightingBox(
  connection: Pick<ActiveConnection, 'refloatControls' | 'state'> | null | undefined,
  control: LightingControl
) {
  const controls = connection?.refloatControls;
  const available = !!controls?.lightingAvailable && controls.status !== 'unavailable';
  const checked = available ? (control === 'headlights' ? controls.headlightsEnabled : controls.ledsEnabled) : null;
  const pending = controls?.pendingAction === control;
  const disabled =
    !available ||
    checked == null ||
    connection?.state !== 'ready' ||
    controls?.flywheelEnabled !== false ||
    controls.ledsEnabled === null ||
    controls.headlightsEnabled === null ||
    !controls.lightingWritable ||
    controls.pendingAction !== null;
  return {
    checked,
    pending,
    disabled,
    status: !available ? 'Unavailable' : checked == null ? 'Unknown' : pending ? 'Pending' : checked ? 'On' : 'Off',
  };
}
