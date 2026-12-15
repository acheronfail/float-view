// Presentation only. Hosts receive no selection data and own system feedback preferences.
export function selectionFeedback() {
  type Feedback = { postMessage(signal: 'selection'): void };
  const host = globalThis as typeof globalThis & {
    floatViewFeedback?: Feedback;
    webkit?: { messageHandlers?: { floatViewFeedback?: Feedback } };
  };
  try {
    (host.floatViewFeedback ?? host.webkit?.messageHandlers?.floatViewFeedback)?.postMessage('selection');
  } catch {
    // Selection still works when the host is unavailable.
  }
}
