import { describe, expect, it } from 'vitest';
import { MockDiagnostics } from '../../../backend-mock/diagnostics';
import { errorDetails, installUiErrorReporting } from './ui-errors';

describe('diagnostics contract', () => {
  it('retains the ten newest incidents with unchanged seven-day expiry', () => {
    let now = 100_000;
    const mock = new MockDiagnostics(() => now);
    for (let i = 0; i < 11; i++) {
      mock.recordRequestFailure();
      now += 60_001;
    }
    const listed = mock.handle(1, 'diagnostics.list', {}, 1);
    expect(listed).toMatchObject({
      result: { incidents: Array.from({ length: 10 }, (_, i) => ({ incidentId: String(11 - i) })) },
    });
    now += 7 * 86_400_000;
    expect(mock.handle(2, 'diagnostics.list', {}, 1)).toMatchObject({ result: { incidents: [] } });
  });

  it('keeps captures immutable, bounded, client owned and clearable', () => {
    let now = 100_000;
    const mock = new MockDiagnostics(() => now);
    const call = (method: string, params = {}, owner = 1) => mock.handle(1, method, params, owner);
    expect(call('diagnostics.capture')).toMatchObject({ result: { incidentId: '1', capturing: true } });
    expect(call('diagnostics.capture')).toMatchObject({ error: { code: 'unavailable' } });
    const prepared = call('diagnostics.prepare', { incidentId: '1' });
    expect(prepared).toMatchObject({ result: { reportId: '2', complete: false } });
    expect(call('diagnostics.export', { reportId: '2' }, 2)).toMatchObject({ error: { code: 'not_found' } });
    expect(call('diagnostics.export', { reportId: '2' })).toMatchObject({ result: { delivery: 'presented' } });
    now += 11_000;
    expect(call('diagnostics.list')).toMatchObject({ result: { incidents: [{ complete: true }] } });
    expect(prepared).toMatchObject({ result: { complete: false } });
    call('diagnostics.prepare', { incidentId: null });
    expect(call('diagnostics.prepare', { incidentId: null })).toMatchObject({ error: { code: 'unavailable' } });
    call('diagnostics.clear');
    expect(call('diagnostics.export', { reportId: '2' })).toMatchObject({ error: { code: 'not_found' } });
    expect(call('diagnostics.list')).toMatchObject({ result: { incidents: [] } });
  });
  it('rejects invalid details and expires handles', () => {
    let now = 100_000;
    const mock = new MockDiagnostics(() => now);
    const call = (method: string, params = {}) => mock.handle(1, method, params, 1);
    for (const params of [{ path: '/private' }, { incidentId: [] }, {}])
      expect(call('diagnostics.prepare', params)).toMatchObject({ error: { code: 'invalid_request' } });
    expect(
      call('diagnostics.uiError', { category: 'exception', feature: 'app', message: { text: 'PRIVATE' } })
    ).toMatchObject({
      error: { code: 'invalid_request' },
    });
    const error = { category: 'exception', feature: 'app', line: null, column: null };
    for (let i = 0; i < 10; i++) expect(call('diagnostics.uiError', error)).toHaveProperty('result');
    expect(call('diagnostics.uiError', error)).toMatchObject({ error: { code: 'unavailable' } });
    const preview = call('diagnostics.prepare', { incidentId: null });
    expect(JSON.stringify(preview)).not.toContain('PRIVATE');
    now += 600_001;
    if ('result' in preview)
      expect(call('diagnostics.export', { reportId: (preview.result as { reportId: string }).reportId })).toMatchObject(
        { error: { code: 'not_found' } }
      );
  });
});
it('captures exception and rejection details while bounding repeated exceptions', async () => {
  const sent: unknown[] = [];
  const target = new EventTarget();
  const dispose = installUiErrorReporting(
    async (e) => {
      sent.push(e);
    },
    Object.assign(target, { setInterval: () => 1, clearInterval: () => {} }) as unknown as Window,
    () => 0
  );
  const reason = new Error('WebSocket ws://127.0.0.1/api/ws?token=PRIVATE');
  reason.stack = 'at update (http://127.0.0.1/app.js:41:7)';
  target.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }));
  for (let i = 0; i < 50; i++)
    target.dispatchEvent(
      Object.assign(new Event('error'), {
        message: 'error',
        error: new Error('Failed /home/PRIVATE/file'),
        lineno: 8,
        colno: 4,
        filename: 'https://private',
      })
    );
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(sent).toHaveLength(10);
  expect(sent[0]).toMatchObject({
    category: 'rejection',
    message: 'WebSocket ws://127.0.0.1/api/ws?[redacted]',
    stack: reason.stack,
  });
  expect(sent[1]).toMatchObject({
    category: 'exception',
    feature: 'app',
    line: 8,
    column: 4,
    message: 'Failed [redacted]',
    stack: expect.stringContaining('Error: Failed'),
  });
  expect(JSON.stringify(sent)).not.toContain('PRIVATE');
  dispose();
});

it('clips by UTF-8 bytes and never serializes arbitrary rejection objects', () => {
  const e = new Error('🛹'.repeat(1024));
  e.stack = '🛹'.repeat(3000);
  const { message, stack } = errorDetails(e);
  expect(new TextEncoder().encode(message).length).toBeLessThanOrEqual(2048);
  expect(new TextEncoder().encode(stack).length).toBeLessThanOrEqual(8192);
  expect(message).toMatch(/🛹…$/u);
  expect(stack).toMatch(/🛹…$/u);
  expect(errorDetails({ message: 'PRIVATE' })).toEqual({});
  expect(errorDetails('Unexpected token } in JSON')).toEqual({ message: 'Unexpected token } in JSON' });
  expect(errorDetails('Unexpected token undefined')).toEqual({ message: 'Unexpected token undefined' });
  expect(errorDetails('Fix: 12.123456,-54.345678')).toEqual({ message: 'Fix: [redacted]' });
});
