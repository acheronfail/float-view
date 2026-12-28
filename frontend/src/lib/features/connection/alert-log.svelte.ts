import { untrack } from 'svelte';
import type { AnnouncementEntry } from '$lib/backend/contract';
import { backendState } from '$lib/backend/state.svelte';

// Share a single on-demand read across the menu and the full-screen log.
export function createAlertLog(visible: () => boolean) {
  const open = $derived(visible());
  const latest = $derived(backendState.snapshot?.latestAnnouncementId);
  let entries = $state.raw<AnnouncementEntry[] | null>(null);
  let failed = $state(false);
  let retry = $state(0);

  $effect(() => {
    void retry;
    failed = false;
    if (!open || latest == null) {
      entries = open ? [] : null;
      return;
    }
    let active = true;
    untrack(() => {
      if (!entries?.length) entries = null;
      void backendState.announcementHistory().then(
        (result) => {
          if (active) entries = result;
        },
        () => {
          if (active) failed = true;
        }
      );
    });
    return () => {
      active = false;
    };
  });

  return {
    get entries() {
      return entries;
    },
    get failed() {
      return failed;
    },
    retry() {
      retry++;
    },
  };
}

export type AlertLog = ReturnType<typeof createAlertLog>;
