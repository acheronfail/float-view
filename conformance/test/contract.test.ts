import assert from 'node:assert/strict';
import test from 'node:test';
import { simulateInterruptedPrune } from '../../frontend/backend-mock/index.ts';
import { ConformanceClient } from '../src/client.ts';
import { assertMethodCoverage } from '../src/method-coverage.ts';
import { runConformance, runRideContinuityConformance } from '../src/suite.ts';
import { mockTarget } from '../targets/mock.ts';

test('only a successful resume of an interrupted prune counts towards coverage', async () => {
  const endpoint = await mockTarget.start();
  const client = await ConformanceClient.open(endpoint.url, endpoint.origin);
  try {
    await assert.rejects(client.request('session.prune.resume', { operationId: 'missing' }));
    assert.throws(() => assertMethodCoverage('interruptedPrune', client), /session\.prune\.resume/);
    const batch = { scope: 'all' as const, targetResolutionSeconds: 10 };
    const preview = await client.request('session.prune.preview', batch);
    const { operationId } = await client.request('session.prune.start', {
      ...batch,
      previewOperationId: preview.operation.operationId,
    });
    simulateInterruptedPrune();
    assert.equal((await client.request('state.get', {})).sessionOperation?.status, 'awaitingResume');
    const resumed = await client.request('session.prune.resume', { operationId });
    assert.equal(resumed.operationId, operationId);
    const done = await client.waitForState(
      (s) => s.sessionOperation?.operationId === operationId && s.sessionOperation.status === 'completed'
    );
    assert.equal(done.sessionOperation?.completedSessions, preview.operation.eligibleSessions);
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
