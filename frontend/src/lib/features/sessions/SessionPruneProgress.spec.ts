import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import type { SessionOperationState } from '$lib/backend/contract';
import SessionPruneProgress from './SessionPruneProgress.svelte';

const operation: SessionOperationState = {
  operationId: 'prune-1',
  kind: 'prune',
  status: 'reclaiming',
  sessionId: 'session-1',
  scope: 'one',
  targetResolutionSeconds: 5,
  completedSessions: 0,
  eligibleSessions: 1,
  error: null,
};

describe('SessionPruneProgress', () => {
  it.each([
    ['queued', 'Pruning sessions…'],
    ['running', 'Pruning sessions…'],
    ['reclaiming', 'Reclaiming space…'],
    ['cancelling', 'Cancelling prune…'],
  ] as const)('shows %s progress and cancellation', (status, label) => {
    const { body } = render(SessionPruneProgress, {
      props: { operation: { ...operation, status }, oncancel: vi.fn(), ondecision: vi.fn() },
    });
    expect(body).toContain(label);
    expect(body).toContain('role="status"');
    expect(body).toContain('>Cancel</button>');
    expect(body.includes('disabled')).toBe(status === 'cancelling');
  });

  it('offers an explicit recovery decision', () => {
    const { body } = render(SessionPruneProgress, {
      props: {
        operation: { ...operation, scope: 'all', sessionId: null, status: 'awaitingResume' },
        oncancel: vi.fn(),
        ondecision: vi.fn(),
      },
    });
    expect(body).toContain('Resume pruning sessions?');
    expect(body).toContain('Stop pruning');
    expect(body).toContain('Already pruned sessions stay pruned');
  });
  it.each(['completed', 'cancelled', 'failed'] as const)(
    'summarizes a %s prune without claiming estimated bytes',
    (status) => {
      const failure = status === 'failed' ? { code: 'unavailable' as const, message: 'Free some storage.' } : null;
      const { body } = render(SessionPruneProgress, {
        props: {
          operation: {
            ...operation,
            scope: 'all',
            status,
            error: failure,
            pruneOutcome: {
              prunedSessions: 4,
              unchangedSessions: 6,
              recoveredBytes: status === 'completed' ? null : 4096,
              cleanupPending: status === 'cancelled',
              cleanupIncomplete: status === 'completed',
            },
          },
          oncancel: vi.fn(),
          ondecision: vi.fn(),
        },
      });
      expect(body.replace(/\s+/g, ' ')).toContain('4 sessions pruned, 6 unchanged.');
      expect(body).toContain('Dismiss');
      if (status === 'completed') {
        expect(body).not.toContain('recovered.');
        expect(body).toContain('Some space could not be reclaimed');
      } else expect(body).toContain('4.0 KB recovered.');
      if (failure) expect(body).toContain(failure.message);
      else if (status === 'cancelled') expect(body).toContain('retry space cleanup automatically');
    }
  );
  it.each(['completed', 'cancelled', 'failed'] as const)('hides terminal %s progress', (status) => {
    expect(
      render(SessionPruneProgress, {
        props: { operation: { ...operation, status }, oncancel: vi.fn(), ondecision: vi.fn() },
      }).body
    ).not.toContain('role="status"');
  });
});
