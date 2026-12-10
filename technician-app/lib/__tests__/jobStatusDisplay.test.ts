// KAN-274. Run with: npm run test:unit (Node's built-in test runner; no Jest in this app).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPEN_JOB_STATUSES,
  isJobActionable,
  isJobClosedForDay,
  isJobOpen,
  jobStatusLabelKey,
} from '../jobStatusDisplay.ts';
import { en } from '../i18n/messages/en.ts';
import { es } from '../i18n/messages/es.ts';

test('en_route is actionable and open, not closed for the day', () => {
  assert.equal(isJobActionable('en_route'), true);
  assert.equal(isJobOpen('en_route'), true);
  assert.equal(isJobClosedForDay('en_route'), false);
});

test('en_route has its own label, never Pending', () => {
  assert.equal(jobStatusLabelKey('en_route'), 'jobs.statusEnRoute');
  assert.equal(en.jobs.statusEnRoute, 'On the way');
  assert.equal(es.jobs.statusEnRoute, 'En camino');
});

test('overdue query statuses match the open helper', () => {
  assert.deepEqual([...OPEN_JOB_STATUSES], ['pending', 'en_route', 'in_progress']);
  for (const s of ['pending', 'en_route', 'in_progress', 'completed', 'skipped', 'cancelled'] as const) {
    assert.equal(isJobOpen(s), (OPEN_JOB_STATUSES as readonly string[]).includes(s), s);
    assert.equal(isJobActionable(s), isJobOpen(s), s);
  }
});

test('existing statuses keep their behaviour', () => {
  assert.equal(jobStatusLabelKey('pending'), 'jobs.statusPending');
  assert.equal(jobStatusLabelKey('in_progress'), 'jobs.statusInProgress');
  assert.equal(isJobActionable('completed'), false);
  assert.equal(isJobClosedForDay('skipped'), true);
  assert.equal(isJobOpen('cancelled'), false);
});

test('en and es job keys stay in parity', () => {
  assert.deepEqual(Object.keys(en.jobs).sort(), Object.keys(es.jobs).sort());
});
