/**
 * Local-only fake provider for KAN-202 E2E (`OPS_AGENT_FAKE_PROVIDER=1`, never in production).
 *
 * It replaces only the model: the same gate, cap, logging and the same read-only tools run, so
 * role, flag, cap and company isolation are still enforced. It never writes data: it can only
 * invoke the read-only tools.
 */
import { createUIMessageStream, type UIMessageChunk } from 'ai';
import type { OpsAgentTools } from '@/lib/ops-agent/tools';

export const FAKE_MODEL_ID = 'fake/ops-agent';

/** Small latency so the loading state is observable in E2E and recordings. */
const FAKE_LATENCY_MS = 700;

type ToolKey = keyof OpsAgentTools;

const WRITE_INTENT = /\b(move|reassign|re-assign|assign|transfer|swap|cancel|delete|reschedule|mover|reasignar|reasigna|asignar|cancelar|eliminar|borrar|cambiar)\b/i;

/** Pick read-only tools from keywords in the question. */
export function planFakeTools(question: string): ToolKey[] {
  const q = question.toLowerCase();
  const picked: ToolKey[] = [];
  if (/incomplete|unfinished|pending|incompleta|pendiente/.test(q)) picked.push('get_incomplete_visits');
  else if (/job|visit|trabajo|visita/.test(q)) picked.push('get_todays_jobs');
  if (/issue|problem|incidenc|problema/.test(q)) picked.push('get_open_issues');
  if (/deliver|entrega|report|reporte/.test(q)) picked.push('get_report_deliveries');
  if (/dashboard|summary|resumen/.test(q) || picked.length === 0) picked.push('get_dashboard_summary');
  return picked;
}

type Result = Record<string, unknown>;

function lines(label: string, items: string[]): string {
  return items.length ? `${label}\n${items.map((item) => `- ${item}`).join('\n')}` : `${label} none.`;
}

function describe(tool: ToolKey, result: Result): string {
  if ('error' in result) return `${tool}: the data could not be loaded.`;
  switch (tool) {
    case 'get_todays_jobs': {
      const jobs = (result.jobs as Array<Result>) ?? [];
      return lines(
        `Today's jobs (${String(result.total)} total):`,
        jobs.map((j) => `**${String(j.property ?? 'Unknown property')}** [${String(j.status)}]`),
      );
    }
    case 'get_incomplete_visits': {
      const visits = (result.visits as Array<Result>) ?? [];
      return lines(
        `Incomplete visits (${String(result.total)}):`,
        visits.map((v) => `**${String(v.property ?? 'Unknown property')}** [${String(v.status)}]`),
      );
    }
    case 'get_open_issues': {
      const issues = (result.issues as Array<Result>) ?? [];
      return lines(
        `Open issues (${String(result.total)}):`,
        issues.map((i) => {
          const name = String(i.property ?? 'Unknown property');
          const days = `${String(i.days_open)} days`;
          const href = typeof i.href === 'string' && i.href.startsWith('/') ? i.href : null;
          return href ? `[**${name}**](${href}) (**${days}**)` : `**${name}** (**${days}**)`;
        }),
      );
    }
    case 'get_report_deliveries': {
      const rows = (result.deliveries as Array<Result>) ?? [];
      return lines(
        `Report deliveries (${String(result.total)} total, ${String(result.unsent_count)} unsent):`,
        rows.map((d) => `${String(d.property ?? 'Unknown property')} [${String(d.status)}]`),
      );
    }
    case 'get_dashboard_summary': {
      const stats = (result.stats as Record<string, number>) ?? {};
      return `Dashboard: ${stats.totalJobs ?? 0} jobs, ${stats.totalRoutes ?? 0} routes, ${stats.totalProperties ?? 0} properties, ${stats.totalTeamMembers ?? 0} team members.`;
    }
  }
}

export type FakeTurnOptions = {
  question: string;
  tools: OpsAgentTools;
  /** Called once with the final text and a rough token estimate. */
  onEnd: (summary: { text: string; inputTokens: number; outputTokens: number }) => Promise<void> | void;
};

export function createFakeTurnStream({ question, tools, onEnd }: FakeTurnOptions): ReadableStream<UIMessageChunk> {
  return createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: 'start' });
      const sections: string[] = [];

      if (WRITE_INTENT.test(question)) {
        sections.push(
          'I can only read information. I cannot move, reassign, or change jobs, routes, or assignments. Please make that change in the app.',
        );
      } else {
        for (const key of planFakeTools(question)) {
          const execute = tools[key].execute as (input: Record<string, never>) => Promise<unknown>;
          const result = (await execute({})) as Result;
          sections.push(describe(key, result));
        }
      }

      await new Promise((resolve) => setTimeout(resolve, FAKE_LATENCY_MS));
      const text = sections.join('\n\n');
      writer.write({ type: 'text-start', id: 'fake-text' });
      writer.write({ type: 'text-delta', id: 'fake-text', delta: text });
      writer.write({ type: 'text-end', id: 'fake-text' });
      writer.write({ type: 'finish' });

      await onEnd({
        text,
        inputTokens: Math.ceil(question.length / 4),
        outputTokens: Math.ceil(text.length / 4),
      });
    },
  });
}
