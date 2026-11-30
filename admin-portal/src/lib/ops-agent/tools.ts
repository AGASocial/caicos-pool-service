/**
 * KAN-202 read-only tools. Each tool wraps the same server-side query helpers as the existing
 * API route it mirrors and runs on the caller's user-scoped Supabase client (JWT + RLS). There
 * are no write tools and nothing here imports the service-role client.
 *
 * Tools are plain `{ description, inputSchema, execute }` definitions so they can be unit tested
 * without the AI SDK and handed straight to `streamText({ tools })`.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { hasEntitlement } from '@/lib/entitlements';
import { filterByMinDays, parseMinDays } from '@/lib/follow-up-jobs';
import { fetchOpenIssues, fetchPropertiesForIssues, OpenIssuesSchemaPendingError } from '@/lib/open-issues';
import { fetchJobsInRange } from '@/lib/jobs-list';
import { fetchDeliveryLogPage } from '@/lib/customer-reports/delivery-log-fetch';
import { parseDeliveryLogQuery, STATUS_GROUPS } from '@/lib/customer-reports/delivery-log-query';
import { fetchDashboardServerData } from '@/lib/server-data';
import { logToolCall, type LogActor } from '@/lib/ops-agent/log';

/** Read-only by construction: this is the complete tool list. */
export const OPS_AGENT_TOOL_NAMES = [
  'get_todays_jobs',
  'get_incomplete_visits',
  'get_open_issues',
  'get_report_deliveries',
  'get_dashboard_summary',
] as const;

export type OpsAgentToolName = (typeof OPS_AGENT_TOOL_NAMES)[number];

export const MAX_TOOL_ROWS = 25;
const INCOMPLETE_EXCLUDED_STATUSES = ['completed', 'cancelled'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOAD_FAILED = { error: 'The data could not be loaded. Tell the user; do not guess.' };

export type OpsAgentToolContext = {
  /** The request's `createAuthenticatedRouteClient()` client: user JWT + RLS. */
  client: SupabaseClient;
  companyId: string;
  userId: string;
  role: string;
  /** Local calendar date (YYYY-MM-DD) of the user, used as "today". */
  today: string;
  /** Conversation / message to attach tool-call log rows to; omit to skip logging. */
  conversationId?: string;
  getMessageId?: () => string | null;
};

type Relation<T> = T | T[] | null | undefined;

function first<T>(value: Relation<T>): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function validDate(value: string | undefined, fallback: string): string {
  return value && DATE_RE.test(value) ? value : fallback;
}

function slimJob(row: Record<string, unknown>) {
  const property = first(row.property as Relation<{ customer_name?: string; address?: string }>);
  const technician = first(row.technician as Relation<{ full_name?: string }>);
  const route = first(row.route as Relation<{ name?: string }>);
  return {
    id: row.id,
    date: row.scheduled_date,
    time: row.scheduled_time ?? null,
    status: row.status,
    property: property?.customer_name ?? null,
    address: property?.address ?? null,
    technician: technician?.full_name ?? null,
    route: route?.name ?? null,
  };
}

function capRows<T>(rows: T[]): { rows: T[]; truncated: boolean } {
  return { rows: rows.slice(0, MAX_TOOL_ROWS), truncated: rows.length > MAX_TOOL_ROWS };
}

type ToolDef<S extends z.ZodTypeAny> = {
  description: string;
  inputSchema: S;
  execute: (input: z.infer<S>) => Promise<unknown>;
};

export function createOpsAgentTools(ctx: OpsAgentToolContext) {
  const supabase = ctx.client;
  const cadenza = ctx.client as unknown as CadenzaSupabaseClient;
  const actor: LogActor = { companyId: ctx.companyId, userId: ctx.userId };

  /** Wraps a loader with append-only logging of the call, its arguments, and a short summary. */
  function define<S extends z.ZodTypeAny>(
    name: OpsAgentToolName,
    description: string,
    inputSchema: S,
    load: (input: z.infer<S>) => Promise<{ result: Record<string, unknown>; summary: Record<string, unknown> }>,
  ): ToolDef<S> {
    return {
      description,
      inputSchema,
      execute: async (input) => {
        let status: 'ok' | 'error' = 'ok';
        let summary: Record<string, unknown> = {};
        let output: unknown;
        try {
          const loaded = await load(input);
          output = loaded.result;
          summary = loaded.summary;
        } catch (error) {
          status = 'error';
          summary = { error: error instanceof Error ? error.message.slice(0, 200) : 'tool failed' };
          output = LOAD_FAILED;
        }
        if (ctx.conversationId) {
          try {
            await logToolCall(supabase, actor, {
              conversationId: ctx.conversationId,
              messageId: ctx.getMessageId?.() ?? null,
              toolName: name,
              args: input ?? {},
              resultSummary: summary,
              status,
            });
          } catch (logError) {
            console.error(
              'ops-agent tool-call log failed:',
              logError instanceof Error ? logError.message : logError,
            );
          }
        }
        return output;
      },
    };
  }

  const dateRangeSchema = z.object({
    date_from: z.string().regex(DATE_RE).optional().describe('First date, YYYY-MM-DD. Defaults to today.'),
    date_to: z.string().regex(DATE_RE).optional().describe('Last date, YYYY-MM-DD. Defaults to date_from.'),
  });

  return {
    get_todays_jobs: define(
      'get_todays_jobs',
      "List today's service jobs for the whole company (status, property, technician, route). Read-only.",
      z.object({}),
      async () => {
        const jobs = await fetchJobsInRange(cadenza, ctx.companyId, {
          dateFrom: ctx.today,
          dateTo: ctx.today,
          limit: 200,
        });
        const byStatus: Record<string, number> = {};
        for (const job of jobs) byStatus[String(job.status)] = (byStatus[String(job.status)] ?? 0) + 1;
        const { rows, truncated } = capRows(jobs.map(slimJob));
        return {
          result: { date: ctx.today, total: jobs.length, by_status: byStatus, jobs: rows, truncated },
          summary: { date: ctx.today, total: jobs.length, by_status: byStatus },
        };
      },
    ),

    get_incomplete_visits: define(
      'get_incomplete_visits',
      'List visits in a date range (default today) whose status is not completed or cancelled. Read-only.',
      dateRangeSchema,
      async (input) => {
        const dateFrom = validDate(input?.date_from, ctx.today);
        const dateTo = validDate(input?.date_to, dateFrom);
        const jobs = await fetchJobsInRange(cadenza, ctx.companyId, {
          dateFrom,
          dateTo: dateTo < dateFrom ? dateFrom : dateTo,
          excludeStatuses: INCOMPLETE_EXCLUDED_STATUSES,
          limit: 200,
        });
        const { rows, truncated } = capRows(jobs.map(slimJob));
        return {
          result: { date_from: dateFrom, date_to: dateTo, total: jobs.length, visits: rows, truncated },
          summary: { date_from: dateFrom, date_to: dateTo, total: jobs.length },
        };
      },
    ),

    get_open_issues: define(
      'get_open_issues',
      'List open issues (open follow-up reports and unresolved problem voice notes), oldest first, with days open. Read-only.',
      z.object({
        min_days: z.number().int().min(0).max(365).optional().describe('Only issues at least this many days old.'),
      }),
      async (input) => {
        let issues;
        try {
          issues = await fetchOpenIssues(supabase, ctx.companyId);
        } catch (error) {
          if (error instanceof OpenIssuesSchemaPendingError) {
            return { result: { error: 'Open issues are not available yet.' }, summary: { schemaPending: true } };
          }
          throw error;
        }
        const filtered = filterByMinDays(issues, parseMinDays(input?.min_days ?? 0));
        const properties = await fetchPropertiesForIssues(supabase, ctx.companyId, filtered);
        const { rows, truncated } = capRows(filtered);
        return {
          result: {
            total: filtered.length,
            truncated,
            issues: rows.map((issue) => ({
              source: issue.source,
              job_id: issue.job_id,
              href: `/jobs/${issue.job_id}`,
              days_open: issue.days_open,
              urgency: issue.urgency,
              categories: issue.issue_categories,
              summary: issue.summary,
              technician: issue.technician_name ?? null,
              property: issue.property_id ? (properties.get(issue.property_id)?.customer_name ?? null) : null,
            })),
          },
          summary: { total: filtered.length, min_days: input?.min_days ?? 0 },
        };
      },
    ),

    get_report_deliveries: define(
      'get_report_deliveries',
      'List customer report deliveries (sent / failed / pending / skipped) newest first, plus the unsent count. Read-only.',
      z.object({
        status: z.enum(STATUS_GROUPS).optional().describe('Filter by delivery status group. Default all.'),
        date_from: z.string().regex(DATE_RE).optional(),
        date_to: z.string().regex(DATE_RE).optional(),
        limit: z.number().int().min(1).max(MAX_TOOL_ROWS).optional(),
      }),
      async (input) => {
        if (!hasEntitlement(ctx.role, 'report', 'view')) {
          return { result: { error: 'Not permitted.' }, summary: { forbidden: true } };
        }
        const params = new URLSearchParams();
        if (input?.status) params.set('status', input.status);
        if (input?.date_from) params.set('date_from', input.date_from);
        if (input?.date_to) params.set('date_to', input.date_to);
        params.set('limit', String(input?.limit ?? MAX_TOOL_ROWS));
        const parsed = parseDeliveryLogQuery(params);
        if (!parsed.ok) return { result: { error: parsed.error }, summary: { invalid: parsed.error } };
        const page = await fetchDeliveryLogPage(cadenza, ctx.companyId, parsed.query);
        if (!page.ok) {
          if (page.schemaPending) {
            return { result: { error: 'Report deliveries are not available yet.' }, summary: { schemaPending: true } };
          }
          throw new Error(page.error);
        }
        return {
          result: {
            total: page.pagination.total,
            unsent_count: page.unsentCount,
            deliveries: page.data.map((row) => ({
              status: row.status,
              recipient: row.recipient,
              reason: row.reason,
              attempts: row.attempt_count,
              created_at: row.created_at,
              job_date: row.job.scheduled_date,
              property: row.property?.customer_name ?? null,
            })),
          },
          summary: { total: page.pagination.total, unsent_count: page.unsentCount, status: input?.status ?? 'all' },
        };
      },
    ),

    get_dashboard_summary: define(
      'get_dashboard_summary',
      'Dashboard summary: company counts, jobs with open issues, and pending jobs today. Read-only.',
      z.object({}),
      async () => {
        const data = await fetchDashboardServerData(
          supabase as unknown as NonNullable<Parameters<typeof fetchDashboardServerData>[0]>,
        );
        if (!data) throw new Error('dashboard unavailable');
        const pending = data.pendingJobsToday.map((job) => ({
          date: job.scheduled_date,
          time: job.scheduled_time,
          status: job.status,
          property: job.property?.customer_name ?? null,
          technician: job.technician?.full_name ?? null,
        }));
        const issueJobs = ('issueJobs' in data ? data.issueJobs : []).map((job) => ({
          date: job.scheduled_date,
          days_open: job.days_open,
          categories: job.issue_categories,
          property: job.property?.customer_name ?? null,
          technician: job.technician?.full_name ?? null,
        }));
        return {
          result: { stats: data.stats, pending_jobs_today: pending, jobs_with_open_issues: issueJobs },
          summary: { stats: data.stats, pending_today: pending.length, issue_jobs: issueJobs.length },
        };
      },
    ),
  };
}

export type OpsAgentTools = ReturnType<typeof createOpsAgentTools>;
