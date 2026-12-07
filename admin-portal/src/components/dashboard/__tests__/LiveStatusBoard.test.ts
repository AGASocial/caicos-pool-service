/**
 * Tests for Live Status Board status mapping and relative time (KAN-64 AC-6, AC-9)
 */

import { describe, it, expect } from '@jest/globals';
import enMessages from '../../../../messages/en.json';
import esMessages from '../../../../messages/es.json';
import {
  getJobStateLabel,
  getRelativeTime,
  type JobStatus,
  type StatusBoardJob,
  type Translate,
} from '../LiveStatusBoard';

const en = enMessages as Record<string, unknown>;
const es = esMessages as Record<string, unknown>;

/** Plain-string translator: resolves {name} placeholders from en.json. */
const t: Translate = (key, values) => {
  const raw = en[key];
  const template = typeof raw === 'string' ? raw : key;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name] ?? `{${name}}`));
};

const minutesAgo = (m: number) => new Date(Date.now() - m * 60 * 1000).toISOString();

function makeJob(status: JobStatus, overrides: Partial<StatusBoardJob> = {}): StatusBoardJob {
  return {
    id: '1',
    status,
    scheduled_date: '2026-12-06',
    scheduled_time: null,
    en_route_at: null,
    technician_id: null,
    route_id: null,
    cadenza_service_reports: null,
    ...overrides,
  };
}

describe('LiveStatusBoard', () => {
  describe('getRelativeTime', () => {
    it('returns "now" for timestamps within the last minute', () => {
      expect(getRelativeTime(new Date(Date.now() - 30000).toISOString(), t)).toBe('now');
    });

    it('returns minutes for timestamps within the last hour', () => {
      expect(getRelativeTime(minutesAgo(5), t)).toBe('5m ago');
    });

    it('returns hours for timestamps older than an hour', () => {
      expect(getRelativeTime(minutesAgo(120), t)).toBe('2h ago');
    });

    it('returns an empty string for null / undefined timestamps', () => {
      expect(getRelativeTime(null, t)).toBe('');
      expect(getRelativeTime(undefined, t)).toBe('');
    });

    it('never goes negative when the clock is slightly ahead', () => {
      expect(getRelativeTime(new Date(Date.now() + 5 * 60 * 1000).toISOString(), t)).toBe('now');
    });
  });

  describe('getJobStateLabel', () => {
    it('en_route with en_route_at: On the way with relative time', () => {
      const state = getJobStateLabel(makeJob('en_route', { en_route_at: minutesAgo(2) }), t);
      expect(state.label).toBe('On the way');
      expect(state.variant).toBe('secondary');
      expect(state.time).toBe('2m ago');
    });

    it('en_route without en_route_at: still On the way, time blank (AC-6)', () => {
      const state = getJobStateLabel(makeJob('en_route'), t);
      expect(state.label).toBe('On the way');
      expect(state.time).toBe('');
    });

    it('in_progress with report arrival: On site with relative time', () => {
      const state = getJobStateLabel(
        makeJob('in_progress', {
          cadenza_service_reports: [{ arrival_time: minutesAgo(15), departure_time: null }],
        }),
        t,
      );
      expect(state.label).toBe('On site');
      expect(state.variant).toBe('default');
      expect(state.time).toBe('15m ago');
    });

    it('in_progress without a report: still On site, time blank (AC-6)', () => {
      const state = getJobStateLabel(makeJob('in_progress'), t);
      expect(state.label).toBe('On site');
      expect(state.time).toBe('');
    });

    it('in_progress with a report that has no arrival_time: On site, time blank', () => {
      const state = getJobStateLabel(
        makeJob('in_progress', {
          cadenza_service_reports: [{ arrival_time: null, departure_time: null }],
        }),
        t,
      );
      expect(state.label).toBe('On site');
      expect(state.time).toBe('');
    });

    it('completed with report departure: Done with relative time', () => {
      const state = getJobStateLabel(
        makeJob('completed', {
          cadenza_service_reports: [
            { arrival_time: minutesAgo(60), departure_time: minutesAgo(30) },
          ],
        }),
        t,
      );
      expect(state.label).toBe('Done');
      expect(state.time).toBe('30m ago');
    });

    it('completed without a report: still Done, time blank (AC-6)', () => {
      const state = getJobStateLabel(makeJob('completed'), t);
      expect(state.label).toBe('Done');
      expect(state.time).toBe('');
    });

    it('completed with a report that has no departure_time: Done, time blank', () => {
      const state = getJobStateLabel(
        makeJob('completed', {
          cadenza_service_reports: [{ arrival_time: minutesAgo(60), departure_time: null }],
        }),
        t,
      );
      expect(state.label).toBe('Done');
      expect(state.time).toBe('');
    });

    it('tolerates a non-array reports value', () => {
      const job = makeJob('completed', {
        cadenza_service_reports: { arrival_time: null, departure_time: null } as never,
      });
      expect(getJobStateLabel(job, t).label).toBe('Done');
    });

    it('pending: Pending, outline, no time', () => {
      const state = getJobStateLabel(makeJob('pending'), t);
      expect(state.label).toBe('Pending');
      expect(state.variant).toBe('outline');
      expect(state.time).toBe('');
    });

    it('skipped: Skipped, outline, no time', () => {
      const state = getJobStateLabel(makeJob('skipped'), t);
      expect(state.label).toBe('Skipped');
      expect(state.variant).toBe('outline');
      expect(state.time).toBe('');
    });

    it('cancelled: quiet outline Cancelled badge, no time', () => {
      const state = getJobStateLabel(makeJob('cancelled'), t);
      expect(state.label).toBe('Cancelled');
      expect(state.variant).toBe('outline');
      expect(state.time).toBe('');
    });
  });

  describe('i18n parity for board keys (AC-9)', () => {
    const BOARD_KEYS = [
      'liveStatusBoard',
      'liveStatusBoardDescription',
      'statusOnTheWay',
      'statusOnSite',
      'statusDone',
      'statusPending',
      'statusSkipped',
      'statusCancelled',
      'allRoutes',
      'allTechnicians',
      'filterByRoute',
      'filterByTechnician',
      'noJobsForToday',
      'timeNow',
      'timeMinutesAgo',
      'timeHoursAgo',
      'upgradeForLiveStatus',
      'upgradeNow',
      'liveStatusUnassigned',
      'liveStatusJobCount',
      'liveStatusLoadError',
      'liveStatusRetry',
    ];

    it.each(BOARD_KEYS)('%s exists in en and es', (key) => {
      expect(en[key]).toEqual(expect.any(String));
      expect(es[key]).toEqual(expect.any(String));
      expect((es[key] as string).length).toBeGreaterThan(0);
    });

    it('descriptions no longer mention location', () => {
      expect(en.liveStatusBoardDescription).toBe('Real-time job status for today');
      expect(es.liveStatusBoardDescription).toBe('Estado de los trabajos de hoy en tiempo real');
    });

    it('the job count key is an ICU plural in both locales', () => {
      expect(en.liveStatusJobCount).toMatch(/\{count, plural,.*one \{.*\}.*other \{.*\}\}/);
      expect(es.liveStatusJobCount).toMatch(/\{count, plural,.*one \{.*\}.*other \{.*\}\}/);
    });
  });
});
