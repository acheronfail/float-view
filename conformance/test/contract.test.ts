import assert from 'node:assert/strict';
import test from 'node:test';
import { holdNextPruneAt, simulateInterruptedPrune } from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';
import { assertMethodCoverage } from '../src/method-coverage.ts';
import { runConformance, runRideContinuityConformance } from '../src/suite.ts';
import { mockTarget } from '../targets/mock.ts';

test('cancelling a running prune preserves uncommitted ride history', async () => {
  const endpoint = await mockTarget.start();
  const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
  try {
    const sessionId = 'session-1';
    const before = await client.request('session.get', { sessionId });
    holdNextPruneAt('running');
    const started = await client.request('session.prune.start', {
      scope: 'one',
      sessionId,
      targetResolutionSeconds: 10,
    });
    assert.equal(started.eligibleSessions, 1);
    const { operationId } = started;
    const running = await client.waitForState(
      (s) => s.sessionOperation?.operationId === operationId && s.sessionOperation.status === 'running'
    );
    const cancelled = await client.request('session.prune.cancel', { operationId });
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.completedSessions, 0);
    assert.equal(cancelled.pruneOutcome?.prunedSessions, 0);
    assert.equal(cancelled.pruneOutcome?.unchangedSessions, 1);
    assert.equal(cancelled.pruneOutcome?.cleanupPending, false);
    const published = await client.waitForState(
      (s) => s.sessionOperation?.operationId === operationId && s.sessionOperation.status === 'cancelled',
      { afterRevision: running.revision }
    );
    assert.deepEqual(published.sessionOperation, cancelled);
    const after = await client.request('state.get', {});
    assert.deepEqual(after.sessionOperation, cancelled);
    assert.equal(after.sessionCatalogRevision, running.sessionCatalogRevision);
    assert.deepEqual(await client.request('session.get', { sessionId }), before);
    assertMethodCoverage('activePrune', client);
  } finally {
    client.close();
    await mockTarget.stop();
  }
});

test('resuming a partially committed prune processes only the remaining rides', async () => {
  const endpoint = await mockTarget.start();
  const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
  try {
    await assert.rejects(client.request('session.prune.resume', { operationId: 'missing' }));
    assert.throws(() => assertMethodCoverage('interruptedPrune', client), /session\.prune\.resume/);
    const batch = { scope: 'all' as const, targetResolutionSeconds: 10 };
    const preview = await client.request('session.prune.preview', batch);
    assert.equal(preview.operation.eligibleSessions, 2);
    const revisions = async () =>
      Promise.all(
        ['session-1', 'session-2'].map(
          async (sessionId) => (await client.request('session.get', { sessionId })).snapshot.historyRevision
        )
      );
    const before = await client.request('state.get', {});
    holdNextPruneAt('reclaiming');
    const { operationId } = await client.request('session.prune.start', {
      ...batch,
      previewOperationId: preview.operation.operationId,
    });
    await client.waitForState(
      (s) => s.sessionOperation?.operationId === operationId && s.sessionOperation.status === 'reclaiming'
    );
    simulateInterruptedPrune();
    const paused = await client.request('state.get', {});
    assert.equal(paused.sessionOperation?.status, 'awaitingResume');
    assert.equal(paused.sessionOperation.completedSessions, 1);
    assert.equal(paused.sessionCatalogRevision, before.sessionCatalogRevision + 1);
    assert.deepEqual((await revisions()).sort(), [0, 1]);
    const resumed = await client.request('session.prune.resume', { operationId });
    assert.equal(resumed.operationId, operationId);
    const done = await client.waitForState(
      (s) => s.sessionOperation?.operationId === operationId && s.sessionOperation.status === 'completed'
    );
    assert.equal(done.sessionOperation?.completedSessions, preview.operation.eligibleSessions);
    assert.equal(done.sessionOperation?.pruneOutcome?.prunedSessions, 2);
    assert.equal(done.sessionOperation?.pruneOutcome?.unchangedSessions, 0);
    assert.equal(done.sessionCatalogRevision, paused.sessionCatalogRevision + 1);
    assert.deepEqual(await revisions(), [1, 1]);
    assertMethodCoverage('interruptedPrune', client);
  } finally {
    client.close();
    await mockTarget.stop();
  }
});

test('a valid UI error produces an exportable diagnostic report', async () => {
  const endpoint = await mockTarget.start();
  const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
  try {
    assert.deepEqual(
      await client.request('diagnostics.uiError', {
        category: 'exception',
        feature: 'app',
        line: 1,
        column: 2,
      }),
      { accepted: true }
    );
    const { incidents } = await client.request('diagnostics.list', {});
    assert.equal(incidents[0]?.reason, 'ui_failure');
    const report = await client.request('diagnostics.prepare', { incidentId: incidents[0]!.incidentId });
    const file = await client.request('diagnostics.export', { reportId: report.reportId });
    assert.equal(file.delivery, 'presented');
    assert.ok(file.fileName.endsWith('.zip'));
    assertMethodCoverage('diagnosticReport', client);
  } finally {
    client.close();
    await mockTarget.stop();
  }
});

test('mock passes canonical black-box conformance', async () => {
  const result = await runConformance(mockTarget);
  assert.equal(result.target, 'mock');
});

test('state predicates are bounded and rejected when the socket closes', async () => {
  const endpoint = await mockTarget.start();
  const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
  try {
    await client.request('state.get', {});
    await assert.rejects(
      client.waitForState(() => false, { timeoutMs: 10 }),
      /Timed out waiting for authoritative state/
    );
    const pending = client.waitForState(() => false, { timeoutMs: 1_000 });
    client.close();
    await assert.rejects(pending, /Backend closed the socket/);
  } finally {
    await mockTarget.stop();
  }
});

test('mock preserves a ride across explicit disconnect and frontend replacement', async () => {
  await runRideContinuityConformance(mockTarget);
});
