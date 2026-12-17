import { logError } from '@/lib/observability/log-error';
/**
 * KAN-202 / KAN-291 read-only tools. Each tool wraps the same server-side query helpers as the
 * existing API route it mirrors and runs on the caller's user-scoped Supabase client (JWT + RLS).
 * Aggregates use exact counts; sample rows are capped and flagged with `truncated`.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { hasEntitlement } from '@/lib/entitlements';
import { filterByMinDays, parseMinDays } from '@/lib/follow-up-jobs';
import { fetchOpenIssues, fetchPropertiesForIssues, OpenIssuesSchemaPendingError } from '@/lib/open-issues';
import { countJobsByStatus, countJobsInRange, fetchJobsInRange } from '@/lib/jobs-list';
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

/** Accept real UUIDs and test fixture ids (non-empty strings). */
function optionalId(value: string | undefined): string | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

type ToolDef<S extends z.ZodTypeAny> = {
  description: string;
  inputSchema: S;
  execute: (input: z.infer<S>) => Promise<unknown>;
};

const jobFilterSchema = z.object({
  technician_id: z.string().min(1).optional().describe('Filter by technician profile id.'),
  property_id: z.string().min(1).optional().describe('Filter by property / pool id.'),
  visit_kind_id: z.string().min(1).optional().describe('Filter by visit type id.'),
  status: z
    .enum(['pending', 'in_progress', 'completed', 'cancelled', 'skipped'])
    .optional()
    .describe('Filter to a single job status.'),
});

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
          } catch (err) {
            logError(
              'ops-agent tool-call log failed:',
              err instanceof Error ? err.message : err,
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
      "List today's service jobs for the company (status, property, technician, route). Returns total_count + by_status over the full filtered set, and up to 25 sample rows with truncated. Read-only.",
      jobFilterSchema,
      async (input) => {
        const base = {
          dateFrom: ctx.today,
          dateTo: ctx.today,
          technicianId: optionalId(input?.technician_id),
          propertyId: optionalId(input?.property_id),
          visitKindId: optionalId(input?.visit_kind_id),
          statuses: input?.status ? [input.status] : undefined,
        };
        const [totalCount, byStatus, jobs] = await Promise.all([
          countJobsInRange(cadenza, ctx.companyId, base),
          countJobsByStatus(cadenza, ctx.companyId, base),
          fetchJobsInRange(cadenza, ctx.companyId, { ...base, limit: MAX_TOOL_ROWS }),
        ]);
        const rows = jobs.map(slimJob);
        const truncated = totalCount > rows.length;
        return {
          result: {
            date: ctx.today,
            total: totalCount,
            total_count: totalCount,
            by_status: byStatus,
            jobs: rows,
            truncated,
          },
          summary: { date: ctx.today, total: totalCount, total_count: totalCount, by_status: byStatus, truncated },
        };
      },
    ),

    get_incomplete_visits: define(
      'get_incomplete_visits',
      'List visits in a date range (default today) whose status is not completed or cancelled. Returns total_count over the full filtered set and up to 25 samples with truncated. Read-only.',
      dateRangeSchema.merge(jobFilterSchema),
      async (input) => {
        const dateFrom = validDate(input?.date_from, ctx.today);
        const dateTo = validDate(input?.date_to, dateFrom);
        const base = {
          dateFrom,
          dateTo: dateTo < dateFrom ? dateFrom : dateTo,
          excludeStatuses: INCOMPLETE_EXCLUDED_STATUSES,
          technicianId: optionalId(input?.technician_id),
          propertyId: optionalId(input?.property_id),
          visitKindId: optionalId(input?.visit_kind_id),
          statuses: input?.status ? [input.status] : undefined,
        };
        // status filter replaces exclude when set
        const filters =
          base.statuses != null
            ? { ...base, excludeStatuses: undefined }
            : base;
        const [totalCount, jobs] = await Promise.all([
          countJobsInRange(cadenza, ctx.companyId, filters),
          fetchJobsInRange(cadenza, ctx.companyId, { ...filters, limit: MAX_TOOL_ROWS }),
        ]);
        const rows = jobs.map(slimJob);
        const truncated = totalCount > rows.length;
        return {
          result: {
            date_from: dateFrom,
            date_to: dateTo,
            total: totalCount,
            total_count: totalCount,
            visits: rows,
            truncated,
          },
          summary: { date_from: dateFrom, date_to: dateTo, total: totalCount, total_count: totalCount, truncated },
        };
      },
    ),

    get_open_issues: define(
      'get_open_issues',
      'List open issues (open follow-up reports and unresolved problem voice notes), oldest first, with days open. Returns total_count and truncated when the list is capped. Read-only.',
      z.object({
        min_days: z.number().int().min(0).max(365).optional().describe('Only issues at least this many days old.'),
        technician_id: z.string().min(1).optional(),
        property_id: z.string().min(1).optional(),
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
        let filtered = filterByMinDays(issues, parseMinDays(input?.min_days ?? 0));
        const techId = optionalId(input?.technician_id);
        const propId = optionalId(input?.property_id);
        if (techId) filtered = filtered.filter((i) => i.technician_id === techId);
        if (propId) filtered = filtered.filter((i) => i.property_id === propId);
        const totalCount = filtered.length;
        const properties = await fetchPropertiesForIssues(supabase, ctx.companyId, filtered);
        const rows = filtered.slice(0, MAX_TOOL_ROWS);
        const truncated = totalCount > rows.length;
        return {
          result: {
            total: totalCount,
            total_count: totalCount,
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
          summary: { total: totalCount, total_count: totalCount, truncated, min_days: input?.min_days ?? 0 },
        };
      },
    ),

    get_report_deliveries: define(
      'get_report_deliveries',
      'List customer report deliveries (sent / failed / pending / skipped) newest first, plus the unsent count. Returns total_count and truncated. Read-only.',
      z.object({
        status: z.enum(STATUS_GROUPS).optional().describe('Filter by delivery status group. Default all.'),
        date_from: z.string().regex(DATE_RE).optional(),
        date_to: z.string().regex(DATE_RE).optional(),
        property_id: z.string().min(1).optional(),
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
        if (input?.property_id) params.set('property_id', input.property_id);
        const pageLimit = input?.limit ?? MAX_TOOL_ROWS;
        params.set('limit', String(pageLimit));
        const parsed = parseDeliveryLogQuery(params);
        if (!parsed.ok) return { result: { error: parsed.error }, summary: { invalid: parsed.error } };
        const page = await fetchDeliveryLogPage(cadenza, ctx.companyId, parsed.query);
        if (!page.ok) {
          if (page.schemaPending) {
            return { result: { error: 'Report deliveries are not available yet.' }, summary: { schemaPending: true } };
          }
          throw new Error(page.error);
        }
        const totalCount = page.pagination.total;
        const truncated = totalCount > page.data.length;
        return {
          result: {
            total: totalCount,
            total_count: totalCount,
            truncated,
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
          summary: {
            total: totalCount,
            total_count: totalCount,
            truncated,
            unsent_count: page.unsentCount,
            status: input?.status ?? 'all',
          },
        };
      },
    ),

    get_dashboard_summary: define(
      'get_dashboard_summary',
      'Dashboard summary: company counts (SQL), jobs with open issues sample, and pending jobs today sample. Samples may be truncated; stats and *_total are full totals. Read-only.',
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

        let pendingTotal = pending.length;
        let issueTotal = issueJobs.length;
        try {
          pendingTotal = await countJobsInRange(cadenza, ctx.companyId, {
            dateFrom: ctx.today,
            dateTo: ctx.today,
            statuses: ['pending'],
          });
        } catch {
          /* keep sample length */
        }
        try {
          const allIssues = await fetchOpenIssues(supabase, ctx.companyId);
          const jobIds = new Set(allIssues.map((i) => i.job_id));
          issueTotal = jobIds.size;
        } catch {
          /* keep sample length */
        }

        const pendingTruncated = pendingTotal > pending.length;
        const issuesTruncated = issueTotal > issueJobs.length;
        return {
          result: {
            stats: data.stats,
            pending_jobs_today: pending,
            pending_total: pendingTotal,
            pending_truncated: pendingTruncated,
            jobs_with_open_issues: issueJobs,
            issue_jobs_total: issueTotal,
            issue_jobs_truncated: issuesTruncated,
            truncated: pendingTruncated || issuesTruncated,
          },
          summary: {
            stats: data.stats,
            pending_today: pending.length,
            pending_total: pendingTotal,
            issue_jobs: issueJobs.length,
            issue_jobs_total: issueTotal,
            truncated: pendingTruncated || issuesTruncated,
          },
        };
      },
    ),
  };
}

export type OpsAgentTools = ReturnType<typeof createOpsAgentTools>;
