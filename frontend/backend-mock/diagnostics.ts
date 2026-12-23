import {
  MAX_DIAGNOSTIC_MESSAGE_BYTES,
  MAX_DIAGNOSTIC_STACK_BYTES,
  tuneReviewEvents,
  tuneSelectionBlocks,
} from '../src/lib/backend/contract.ts';
import type {
  DiagnosticIncident,
  DiagnosticPreview,
  DiagnosticUiError,
  Response,
} from '../src/lib/backend/contract.ts';

/** Synthetic OS presentation in the mock; production ZIP bytes are owned by Rust. */
export class MockDiagnostics {
  private next = 0;
  private lastManual: number | null = null;
  private incidents: (DiagnosticIncident & { created: number })[] = [];
  private reports = new Map<string, { owner: number; expires: number; preview: DiagnosticPreview }>();
  private uiLimits = new Map<number, { start: number; count: number }>();
  private total = { start: 0, count: 0 };
  private readonly now: () => number;
  constructor(now = () => Date.now()) {
    this.now = now;
  }
  disconnect(owner: number) {
    for (const [id, report] of this.reports) if (report.owner === owner) this.reports.delete(id);
    this.uiLimits.delete(owner);
  }
  recordRequestFailure() {
    this.recordFailure('backend_request_failure');
  }
  recordCalibrationComplete() {
    this.recordFailure('calibration_complete');
  }
  recordCalibrationFailure() {
    this.recordFailure('calibration_failure');
  }
  private recordFailure(
    reason: 'configuration_failure' | 'backend_request_failure' | 'calibration_failure' | 'calibration_complete'
  ) {
    const now = this.now();
    if (!this.incidents.length || now - this.incidents.at(-1)!.created >= 60_000) {
      this.incidents.push({
        incidentId: String(++this.next),
        reason,
        complete: false,
        clipped: false,
        ageMs: 0,
        created: now,
      });
      this.incidents = this.incidents.slice(-10);
    }
  }
  handle(id: number, method: string, params: Record<string, unknown>, owner: number): Response {
    const ok = (result: unknown): Response => ({ id, result });
    const fail = (code: 'invalid_request' | 'not_found' | 'unavailable'): Response => ({
      id,
      error: { code, message: 'Diagnostic request could not be completed' },
    });
    const only = (...keys: string[]) => Object.keys(params).every((k) => keys.includes(k));
    const now = this.now();
    this.incidents = this.incidents.filter((i) => now - i.created < 7 * 86_400_000);
    for (const [key, r] of this.reports) if (now >= r.expires) this.reports.delete(key);
    if (method === 'diagnostics.report') {
      if ('tuneUnavailable' in params) {
        if (
          !only('tuneUnavailable', 'tuneId') ||
          !tuneSelectionBlocks.some((reason) => reason === params.tuneUnavailable) ||
          typeof params.tuneId !== 'string' ||
          !/^[A-Za-z0-9_.-]{1,128}$/.test(params.tuneId)
        )
          return fail('invalid_request');
        this.recordFailure('configuration_failure');
        return ok({ accepted: true });
      }
      if ('tuneEvent' in params) {
        if (Object.keys(params).length !== 1 || !tuneReviewEvents.some((event) => event === params.tuneEvent))
          return fail('invalid_request');
        if (params.tuneEvent === 'settle_timeout' || params.tuneEvent === 'apply_unconfirmed')
          this.recordFailure('configuration_failure');
        return ok({ accepted: true });
      }
      const limits = {
        snapshots: 10_000,
        max_sample_age_ms: 86_400_000,
        max_delivery_gap_ms: 86_400_000,
        max_handler_ms: 60_000,
      };
      if (
        Object.keys(params).length !== 4 ||
        Object.entries(limits).some(
          ([key, limit]) =>
            !Number.isSafeInteger(params[key]) || (params[key] as number) < 0 || (params[key] as number) > limit
        )
      )
        return fail('invalid_request');
      return ok({ accepted: true });
    }
    if (method === 'diagnostics.list') {
      if (!only()) return fail('invalid_request');
      return ok({
        persistence: 'available',
        droppedRecords: 0,
        incidents: [...this.incidents]
          .reverse()
          .map(({ created, ...i }) => ({ ...i, ageMs: now - created, complete: now - created >= 10_000 })),
      });
    }
    if (method === 'diagnostics.capture') {
      if (!only()) return fail('invalid_request');
      if (this.lastManual !== null && now - this.lastManual < 10_000) return fail('unavailable');
      this.lastManual = now;
      const incidentId = String(++this.next);
      this.incidents.push({ incidentId, reason: 'manual', complete: false, clipped: false, ageMs: 0, created: now });
      this.incidents = this.incidents.slice(-10);
      return ok({ incidentId, capturing: true });
    }
    if (method === 'diagnostics.prepare') {
      if (
        !only('incidentId', 'replaceReportId') ||
        !('incidentId' in params) ||
        (params.incidentId !== null &&
          (typeof params.incidentId !== 'string' || !/^[0-9]{1,20}$/.test(params.incidentId)))
      )
        return fail('invalid_request');
      const incident =
        params.incidentId === null ? null : this.incidents.find((i) => i.incidentId === params.incidentId);
      if (params.incidentId !== null && !incident) return fail('not_found');
      if ('replaceReportId' in params) {
        if (typeof params.replaceReportId !== 'string' || !/^[0-9]{1,20}$/.test(params.replaceReportId))
          return fail('invalid_request');
        if (this.reports.get(params.replaceReportId)?.owner !== owner) return fail('not_found');
        this.reports.delete(params.replaceReportId);
      }
      if (this.reports.size >= 2) return fail('unavailable');
      const reportId = String(++this.next);
      const complete = !incident || now - incident.created >= 10_000;
      const preview = {
        reportId,
        summary: `Float View diagnostic report ${reportId}\nBuild: mock\nReason: ${incident?.reason ?? 'manual'}\nComplete capture: ${complete}\nController/motor/battery: unknown\n\nIncludes structured connection, protocol, lifecycle and timing facts.\nIncludes current context, attempted Bluetooth device identifiers and advertised names, error messages and stacks, saved tune values, saved board and tune names and IDs, configuration contents, schema identities, non-location telemetry and classified protocol payloads. VESC discovery packets can contain hardware identifiers and firmware text.\nExcludes routes traveled, credentials and unclassified or location-bearing packets.\n`,
        complete,
        clipped: false,
        droppedRecords: 0,
        expiresInMs: 600_000,
      };
      this.reports.set(reportId, { owner, expires: now + 600_000, preview });
      return ok(structuredClone(preview));
    }
    if (method === 'diagnostics.export') {
      if (!only('reportId') || typeof params.reportId !== 'string' || !/^[0-9]{1,20}$/.test(params.reportId))
        return fail('invalid_request');
      const report = this.reports.get(params.reportId);
      if (!report || report.owner !== owner) return fail('not_found');
      return ok({ fileName: `float-view-diagnostics-${params.reportId}.zip`, delivery: 'presented' });
    }
    if (method === 'diagnostics.clear') {
      if (!only()) return fail('invalid_request');
      this.incidents = [];
      this.reports.clear();
      this.lastManual = null;
      return ok({ accepted: true });
    }
    if (method === 'diagnostics.uiError') {
      const e = params as unknown as DiagnosticUiError;
      if (
        !only('category', 'feature', 'line', 'column', 'message', 'stack') ||
        (e.message != null &&
          (typeof e.message !== 'string' ||
            new TextEncoder().encode(e.message).length > MAX_DIAGNOSTIC_MESSAGE_BYTES)) ||
        (e.stack != null &&
          (typeof e.stack !== 'string' || new TextEncoder().encode(e.stack).length > MAX_DIAGNOSTIC_STACK_BYTES)) ||
        !['exception', 'rejection', 'protocol', 'request'].includes(e.category) ||
        !['app', 'connection', 'configuration', 'sessions', 'storage'].includes(e.feature) ||
        ['line', 'column'].some(
          (k) =>
            params[k] != null &&
            (!Number.isInteger(params[k]) || Number(params[k]) < 0 || Number(params[k]) > 0xffff_ffff)
        )
      )
        return fail('invalid_request');
      if (now - this.total.start >= 60_000) {
        this.total = { start: now, count: 0 };
        this.uiLimits.clear();
      }
      if (this.uiLimits.size >= 64 && !this.uiLimits.has(owner)) return fail('unavailable');
      const limit = this.uiLimits.get(owner) ?? { start: now, count: 0 };
      if (now - limit.start >= 60_000) {
        limit.start = now;
        limit.count = 0;
      }
      if (limit.count >= 10 || this.total.count >= 30) return fail('unavailable');
      limit.count++;
      this.total.count++;
      this.uiLimits.set(owner, limit);
      if (!this.incidents.length || now - this.incidents.at(-1)!.created >= 60_000) {
        this.incidents.push({
          incidentId: String(++this.next),
          reason: 'ui_failure',
          complete: false,
          clipped: false,
          ageMs: 0,
          created: now,
        });
        this.incidents = this.incidents.slice(-10);
      }
      return ok({ accepted: true });
    }
    return fail('invalid_request');
  }
}
