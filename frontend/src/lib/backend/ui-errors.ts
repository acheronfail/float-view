import filters from '../../../../backends/core/backend-service/src/diagnostics/filters.json' with { type: 'json' };
import { MAX_DIAGNOSTIC_MESSAGE_BYTES, MAX_DIAGNOSTIC_STACK_BYTES, type DiagnosticUiError } from './contract';

const sensitive = new RegExp(filters.join('|'), 'gi');
const encoder = new TextEncoder();

function bounded(text: string, limit: number): string {
  // Inspect beyond the cutoff so a credential straddling it is still masked.
  const safe = text.slice(0, limit + 256).replace(sensitive, '[redacted]');
  const bytes = new Uint8Array(limit);
  const { written, read } = encoder.encodeInto(safe, bytes);
  if (read === safe.length && text.length <= limit + 256) return new TextDecoder().decode(bytes.subarray(0, written));
  const suffix = '…';
  const clipped = encoder.encodeInto(safe, bytes.subarray(0, limit - 3));
  return new TextDecoder().decode(bytes.subarray(0, clipped.written)) + suffix;
}

export function errorDetails(reason: unknown, fallback?: string): Pick<DiagnosticUiError, 'message' | 'stack'> {
  try {
    const message = typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : fallback;
    const stack = reason instanceof Error ? reason.stack : undefined;
    return {
      ...(typeof message === 'string' && message ? { message: bounded(message, MAX_DIAGNOSTIC_MESSAGE_BYTES) } : {}),
      ...(typeof stack === 'string' && stack ? { stack: bounded(stack, MAX_DIAGNOSTIC_STACK_BYTES) } : {}),
    };
  } catch {
    // A thrown object may have a hostile getter. Never report the reporter.
    return {};
  }
}

export function installUiErrorReporting(
  send: (error: DiagnosticUiError) => Promise<unknown>,
  target: Window = window,
  now: () => number = () => performance.now()
): () => void {
  let windowStart = now();
  let count = 0;
  let sending = false;
  let stopped = false;
  const queue: DiagnosticUiError[] = [];
  const flush = async () => {
    if (sending || stopped) return;
    sending = true;
    try {
      while (queue.length && !stopped) {
        try {
          await send(queue[0]!);
          queue.shift();
        } catch {
          break;
        } // Retry on the next event/timer; never report this failure.
      }
    } finally {
      sending = false;
    }
  };
  const report = (category: DiagnosticUiError['category'], reason: unknown, event?: ErrorEvent) => {
    if (now() - windowStart >= 60_000) {
      windowStart = now();
      count = 0;
    }
    if (count >= 10 || queue.length >= 10) return;
    count++;
    queue.push({
      category,
      feature: 'app',
      line: event?.lineno ?? null,
      column: event?.colno ?? null,
      ...errorDetails(reason, event?.message),
    });
    void flush();
  };
  const exception = (event: ErrorEvent) => report('exception', event.error, event);
  const rejection = (event: PromiseRejectionEvent) => report('rejection', event.reason);
  target.addEventListener('error', exception);
  target.addEventListener('unhandledrejection', rejection);
  const retry = target.setInterval(() => void flush(), 5_000);
  return () => {
    stopped = true;
    queue.length = 0;
    target.removeEventListener('error', exception);
    target.removeEventListener('unhandledrejection', rejection);
    target.clearInterval(retry);
  };
}
