/**
 * Payroll export — per-technician completed pools for a date range.
 * Pure helpers (no I/O) so they can be unit-tested; the route does the queries.
 *
 * KAN-158 extends rows with route, as-of property rates, extras, and money totals.
 */
import { fromCents, normalizeStored, toCents, type PriceAmount } from '@/lib/property-pricing';
import { businessDayEndUtc, resolveRateAsOf, type PriceHistoryEntry } from '@/lib/payroll-rates';

export type PayrollRow = {
  jobId: string;
  technicianId: string;
  technicianName: string;
  date: string; // scheduled_date (YYYY-MM-DD)
  customer: string;
  address: string;
  completedAt: string | null; // ISO timestamp (report departure_time, else job updated_at)
  propertyId: string | null;
  routeId: string | null;
  routeName: string;
  customerPrice: PriceAmount;
  technicianPay: PriceAmount;
  /** KAN-157 snake_case contract when present. */
  extra_customer_price: PriceAmount;
  extra_technician_pay: PriceAmount;
  customerTotal: number;
  technicianTotal: number;
  /** At least one of the two property rates came from history. */
  ratesFrom: 'history' | 'current';
};

export type PayrollTechSummary = {
  technicianId: string;
  fullName: string;
  completed: number;
};

export type PayrollTechnicianTotal = {
  technicianId: string;
  fullName: string;
  completed: number;
  technicianPay: number;
  extraTechnicianPay: number;
  technicianTotal: number;
  customerTotal: number;
  missingTechnicianPay: number;
};

export type PayrollTotals = {
  completed: number;
  technicianPay: number;
  extraTechnicianPay: number;
  technicianTotal: number;
  customerPrice: number;
  extraCustomerPrice: number;
  customerTotal: number;
  missingTechnicianPay: number;
};

type JobRow = {
  id: string;
  scheduled_date: string;
  updated_at?: string | null;
  technician_id: string | null;
  property_id?: string | null;
  route_id?: string | null;
  extra_customer_price?: unknown;
  extra_technician_pay?: unknown;
  technician?: { full_name?: string | null } | { full_name?: string | null }[] | null;
  route?: { name?: string | null } | { name?: string | null }[] | null;
  property?:
    | {
        customer_name?: string | null;
        address?: string | null;
        city?: string | null;
        state?: string | null;
        zip?: string | null;
        customer_price?: unknown;
        technician_pay?: unknown;
      }
    | {
        customer_name?: string | null;
        address?: string | null;
        city?: string | null;
        state?: string | null;
        zip?: string | null;
        customer_price?: unknown;
        technician_pay?: unknown;
      }[]
    | null;
  reports?: { departure_time?: string | null; is_deleted?: boolean | null }[] | null;
};

export type HistoryIndex = Map<string, PriceHistoryEntry[]>;

function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

/** Sum nullable amounts in integer cents (unset = 0). */
export function sumMoneyCents(...values: PriceAmount[]): number {
  let cents = 0;
  for (const v of values) {
    if (v === null) continue;
    const c = toCents(v);
    if (c !== null) cents += c;
  }
  return cents;
}

export function moneyFromCents(cents: number): number {
  return fromCents(cents);
}

/** Format a source money cell: blank when unset, otherwise two decimals. */
export function formatMoneyCell(value: PriceAmount): string {
  if (value === null) return '';
  const cents = toCents(value);
  if (cents === null) return '';
  return fromCents(cents).toFixed(2);
}

/** Totals always show two decimals (including 0.00). */
export function formatMoneyTotal(value: number): string {
  const cents = toCents(value);
  return fromCents(cents ?? 0).toFixed(2);
}

function historyKey(propertyId: string, field: 'customer_price' | 'technician_pay'): string {
  return `${propertyId}|${field}`;
}

export function indexPriceHistory(
  rows: Array<{
    id?: string;
    property_id: string;
    field: string;
    old_value: unknown;
    new_value: unknown;
    created_at: string;
  }>,
): HistoryIndex {
  const index: HistoryIndex = new Map();
  for (const row of rows) {
    if (row.field !== 'customer_price' && row.field !== 'technician_pay') continue;
    const key = historyKey(row.property_id, row.field);
    const list = index.get(key) ?? [];
    list.push({
      id: row.id,
      old_value: row.old_value,
      new_value: row.new_value,
      created_at: row.created_at,
    });
    index.set(key, list);
  }
  for (const [, list] of index) {
    list.sort((a, b) => {
      const cmp = a.created_at.localeCompare(b.created_at);
      if (cmp !== 0) return cmp;
      return (a.id ?? '').localeCompare(b.id ?? '');
    });
  }
  return index;
}

export function mapPayrollRows(
  jobs: JobRow[],
  history: HistoryIndex = new Map(),
): PayrollRow[] {
  const rows = jobs
    .filter((j) => j.technician_id)
    .map((j) => {
      const prop = one(j.property);
      const tech = one(j.technician);
      const route = one(j.route);
      const report = (j.reports ?? []).find((r) => !r.is_deleted && r.departure_time);
      const addr = [prop?.address, prop?.city, [prop?.state, prop?.zip].filter(Boolean).join(' ')]
        .filter((s) => s && String(s).trim())
        .join(', ');
      const propertyId = j.property_id ?? null;
      const cutoff = businessDayEndUtc(j.scheduled_date);

      let customerPrice: PriceAmount = normalizeStored(prop?.customer_price);
      let technicianPay: PriceAmount = normalizeStored(prop?.technician_pay);
      let customerFromHistory = false;
      let payFromHistory = false;

      if (propertyId) {
        const custHist = history.get(historyKey(propertyId, 'customer_price')) ?? [];
        const payHist = history.get(historyKey(propertyId, 'technician_pay')) ?? [];
        if (custHist.length > 0) {
          customerPrice = resolveRateAsOf(custHist, prop?.customer_price, cutoff);
          customerFromHistory = true;
        }
        if (payHist.length > 0) {
          technicianPay = resolveRateAsOf(payHist, prop?.technician_pay, cutoff);
          payFromHistory = true;
        }
      }

      const extraCustomer = normalizeStored(j.extra_customer_price);
      const extraTech = normalizeStored(j.extra_technician_pay);
      const customerTotal = moneyFromCents(sumMoneyCents(customerPrice, extraCustomer));
      const technicianTotal = moneyFromCents(sumMoneyCents(technicianPay, extraTech));

      return {
        jobId: j.id,
        technicianId: j.technician_id as string,
        technicianName: tech?.full_name?.trim() || 'Unknown',
        date: j.scheduled_date,
        customer: prop?.customer_name ?? '',
        address: addr,
        completedAt: report?.departure_time ?? j.updated_at ?? null,
        propertyId,
        routeId: j.route_id ?? null,
        routeName: route?.name?.trim() ?? '',
        customerPrice,
        technicianPay,
        extra_customer_price: extraCustomer,
        extra_technician_pay: extraTech,
        customerTotal,
        technicianTotal,
        ratesFrom: customerFromHistory || payFromHistory ? ('history' as const) : ('current' as const),
      };
    });
  rows.sort(
    (a, b) =>
      a.technicianName.localeCompare(b.technicianName) ||
      a.date.localeCompare(b.date) ||
      (a.completedAt ?? '').localeCompare(b.completedAt ?? '') ||
      a.jobId.localeCompare(b.jobId),
  );
  return rows;
}

/** Format an ISO timestamp as local time "YYYY-MM-DD HH:mm" in the given IANA zone. */
export function formatCompletedTime(iso: string | null, timeZone = 'America/Chicago'): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')} ${hour}:${get('minute')}`;
}

export function csvEscape(value: unknown): string {
  let s = value == null ? '' : String(value);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Same leading-character neutralization as CSV, for xlsx text cells (never formulas). */
export function neutralizeSpreadsheetText(value: unknown): string {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return s;
}

export type PayrollLocale = 'en' | 'es';

const CSV_LABELS: Record<
  PayrollLocale,
  { header: string[]; summary: string[]; grandTotal: string }
> = {
  en: {
    header: [
      'Technician',
      'Date',
      'Customer',
      'Address',
      'Completed Time',
      'Route',
      'Customer Price',
      'Technician Pay',
      'Extra Customer Price',
      'Extra Technician Pay',
      'Customer Total',
      'Technician Total',
    ],
    summary: [
      'Technician',
      'Completed Pools',
      'Technician Pay',
      'Extra Technician Pay',
      'Technician Total',
      'Customer Total',
      'Pay Not Set',
    ],
    grandTotal: 'Total',
  },
  es: {
    header: [
      'Técnico',
      'Fecha',
      'Cliente',
      'Dirección',
      'Hora de finalización',
      'Ruta',
      'Precio al cliente',
      'Pago al técnico',
      'Precio extra al cliente',
      'Pago extra al técnico',
      'Total al cliente',
      'Total al técnico',
    ],
    summary: [
      'Técnico',
      'Piscinas completadas',
      'Pago al técnico',
      'Pago extra al técnico',
      'Total al técnico',
      'Total al cliente',
      'Pago no definido',
    ],
    grandTotal: 'Total',
  },
};

export function payrollLocale(value: string | null | undefined): PayrollLocale {
  return value && value.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export const PAYROLL_CSV_HEADER = CSV_LABELS.en.header;
export const UTF8_BOM = '\uFEFF';

export type PayrollCsvOptions = {
  timeZone?: string;
  locale?: PayrollLocale;
  /** Append a blank line + per-technician totals block. Off by default so that
   *  the number of data rows equals the "completed" count on the Reports screen. */
  includeSummary?: boolean;
  /** Prefer technicianTotals (money-aware). Falls back to summary counts only. */
  technicianTotals?: PayrollTechnicianTotal[];
  grandTotal?: PayrollTotals;
};

export function buildTechnicianTotals(rows: PayrollRow[]): PayrollTechnicianTotal[] {
  const byId = new Map<string, PayrollTechnicianTotal>();
  for (const r of rows) {
    let agg = byId.get(r.technicianId);
    if (!agg) {
      agg = {
        technicianId: r.technicianId,
        fullName: r.technicianName,
        completed: 0,
        technicianPay: 0,
        extraTechnicianPay: 0,
        technicianTotal: 0,
        customerTotal: 0,
        missingTechnicianPay: 0,
      };
      byId.set(r.technicianId, agg);
    }
    agg.completed += 1;
    agg.technicianPay = moneyFromCents(
      sumMoneyCents(agg.technicianPay, r.technicianPay),
    );
    agg.extraTechnicianPay = moneyFromCents(
      sumMoneyCents(agg.extraTechnicianPay, r.extra_technician_pay),
    );
    agg.technicianTotal = moneyFromCents(
      sumMoneyCents(agg.technicianTotal, r.technicianTotal),
    );
    agg.customerTotal = moneyFromCents(sumMoneyCents(agg.customerTotal, r.customerTotal));
    if (r.technicianPay === null) agg.missingTechnicianPay += 1;
  }
  return [...byId.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export function buildPayrollTotals(rows: PayrollRow[]): PayrollTotals {
  let technicianPay = 0;
  let extraTechnicianPay = 0;
  let technicianTotal = 0;
  let customerPrice = 0;
  let extraCustomerPrice = 0;
  let customerTotal = 0;
  let missingTechnicianPay = 0;
  for (const r of rows) {
    technicianPay += sumMoneyCents(r.technicianPay);
    extraTechnicianPay += sumMoneyCents(r.extra_technician_pay);
    technicianTotal += sumMoneyCents(r.technicianTotal);
    customerPrice += sumMoneyCents(r.customerPrice);
    extraCustomerPrice += sumMoneyCents(r.extra_customer_price);
    customerTotal += sumMoneyCents(r.customerTotal);
    if (r.technicianPay === null) missingTechnicianPay += 1;
  }
  return {
    completed: rows.length,
    technicianPay: moneyFromCents(technicianPay),
    extraTechnicianPay: moneyFromCents(extraTechnicianPay),
    technicianTotal: moneyFromCents(technicianTotal),
    customerPrice: moneyFromCents(customerPrice),
    extraCustomerPrice: moneyFromCents(extraCustomerPrice),
    customerTotal: moneyFromCents(customerTotal),
    missingTechnicianPay,
  };
}

function rowCsvCells(r: PayrollRow, timeZone: string): string[] {
  return [
    r.technicianName,
    r.date,
    r.customer,
    r.address,
    formatCompletedTime(r.completedAt, timeZone),
    r.routeName,
    formatMoneyCell(r.customerPrice),
    formatMoneyCell(r.technicianPay),
    formatMoneyCell(r.extra_customer_price),
    formatMoneyCell(r.extra_technician_pay),
    formatMoneyTotal(r.customerTotal),
    formatMoneyTotal(r.technicianTotal),
  ];
}

/** Excel-compatible CSV (UTF-8 BOM + CRLF): header + one row per completed job. */
export function buildPayrollCsv(
  rows: PayrollRow[],
  summary: PayrollTechSummary[],
  opts: PayrollCsvOptions | string = {},
): string {
  const o: PayrollCsvOptions = typeof opts === 'string' ? { timeZone: opts } : opts;
  const timeZone = o.timeZone ?? 'America/Chicago';
  const labels = CSV_LABELS[o.locale ?? 'en'];
  const lines: string[] = [labels.header.map(csvEscape).join(',')];
  for (const r of rows) {
    lines.push(rowCsvCells(r, timeZone).map(csvEscape).join(','));
  }
  if (o.includeSummary) {
    const techTotals = o.technicianTotals ?? buildTechnicianTotals(rows);
    const grand = o.grandTotal ?? buildPayrollTotals(rows);
    if (techTotals.length || summary.length) {
      lines.push('');
      lines.push(labels.summary.map(csvEscape).join(','));
      if (techTotals.length) {
        for (const s of techTotals) {
          lines.push(
            [
              s.fullName,
              s.completed,
              formatMoneyTotal(s.technicianPay),
              formatMoneyTotal(s.extraTechnicianPay),
              formatMoneyTotal(s.technicianTotal),
              formatMoneyTotal(s.customerTotal),
              s.missingTechnicianPay,
            ]
              .map(csvEscape)
              .join(','),
          );
        }
        lines.push(
          [
            labels.grandTotal,
            grand.completed,
            formatMoneyTotal(grand.technicianPay),
            formatMoneyTotal(grand.extraTechnicianPay),
            formatMoneyTotal(grand.technicianTotal),
            formatMoneyTotal(grand.customerTotal),
            grand.missingTechnicianPay,
          ]
            .map(csvEscape)
            .join(','),
        );
      } else {
        for (const s of summary) lines.push([s.fullName, s.completed].map(csvEscape).join(','));
      }
    }
  }
  return UTF8_BOM + lines.join('\r\n') + '\r\n';
}

/** Count of completed, technician-assigned jobs according to get_job_report_stats. */
export function statsCompletedTotal(byTechnician: { completed: number }[] | null | undefined): number {
  return (byTechnician ?? []).reduce((n, t) => n + (t.completed || 0), 0);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isValidDate(s: string | null): s is string {
  if (!s || !DATE_RE.test(s)) return false;
  return !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
}

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPayrollUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function payrollCsvLabels(locale: PayrollLocale) {
  return CSV_LABELS[locale];
}
