import type { Snippet } from 'svelte';
import type { IconName } from '$lib/ui/icon';
import type { MenuItemAppearance } from '$lib/ui/MenuItem.svelte';

export type AppHeaderAction = {
  label: string;
  shortLabel?: string;
  detail?: string;
  badge?: { text: string; label: string };
  group?: string;
  unavailableReason?: string;
  icon?: IconName;
  appearance?: MenuItemAppearance;
  disabled?: boolean;
  checked?: boolean | null;
  selected?: boolean;
  pending?: boolean;
  onactivate: (closeMenu: () => void) => void | Promise<void>;
};

export type AppHeaderPatch = {
  title?: string;
  subtitle?: string;
  subtitleSnippet?: Snippet;
  accessory?: Snippet;
  subtitleClass?: string;
  titleClass?: string;
  bottomBorder?: boolean;
  backHref?: string;
  backLabel?: string;
  /** Retain native Back routing when the visible action is in the header menu. */
  backInMenu?: boolean;
  menuLabel?: string;
  menuPresentation?: 'overlay';
  menuUnavailable?: boolean;
  blockEdgeBack?: boolean;
  menuWarning?: string;
  menuNotice?: { title: string; detail: string };
  menu?: AppHeaderAction[];
};

export type AppHeaderConfig = AppHeaderPatch & {
  title: string;
};

export type AppHeaderContext = {
  readonly menuOpen: boolean;
  set(owner: string, patch: AppHeaderPatch): void;
  clear(owner: string): void;
  openMenu(): void;
  closeMenu(): void;
  focusMenu(): void;
};

export const APP_HEADER_CONTEXT = Symbol('app-header-context');
