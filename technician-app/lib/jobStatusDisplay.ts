import type { ServiceJob } from '@/lib/database.types';

export type JobStatus = ServiceJob['status'];

/** Statuses the technician still has to work. Used by helpers and the overdue query. */
export const OPEN_JOB_STATUSES = ['pending', 'en_route', 'in_progress'] as const satisfies readonly JobStatus[];

function isOpenStatus(status: JobStatus): boolean {
  return (OPEN_JOB_STATUSES as readonly JobStatus[]).includes(status);
}

/** Jobs the technician can still open and work (start or continue). */
export function isJobActionable(status: JobStatus): boolean {
  return isOpenStatus(status);
}

/** i18n key for a status badge. */
export function jobStatusLabelKey(status: JobStatus): string {
  switch (status) {
    case 'completed':
      return 'common.completed';
    case 'skipped':
      return 'jobs.statusSkipped';
    case 'cancelled':
      return 'jobs.statusCancelled';
    case 'in_progress':
      return 'jobs.statusInProgress';
    case 'en_route':
      return 'jobs.statusEnRoute';
    default:
      return 'jobs.statusPending';
  }
}

/** Count toward "still to do" indicators (dots, overdue-style lists). */
export function isJobOpen(status: JobStatus): boolean {
  return isOpenStatus(status);
}

/** Count toward "done for the day" indicators (progress bar, calendar dots). */
export function isJobClosedForDay(status: JobStatus): boolean {
  return status === 'completed' || status === 'skipped';
}
