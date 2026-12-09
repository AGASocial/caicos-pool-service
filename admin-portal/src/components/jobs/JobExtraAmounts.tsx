'use client';

/**
 * KAN-157: the two optional "extra on this job" amounts (customer price / technician pay).
 * Office roles only (the parent decides whether to render it; the API enforces it too).
 * Values are strings so an empty input means "not set" (null on save).
 */
import { useTranslations } from 'next-intl';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  parseAmount,
  parseAmountInput,
  formatUsd,
  normalizeStored,
} from '@/lib/property-pricing';
import { JOB_EXTRA_FIELDS, type JobExtraField, type JobExtras } from '@/lib/job-extras';

export type JobExtraTexts = Record<JobExtraField, string>;

export const EMPTY_JOB_EXTRA_TEXTS: JobExtraTexts = {
  extra_customer_price: '',
  extra_technician_pay: '',
};

/** Stored value (number | numeric string | null) => text for the input ('' when unset). */
export function jobExtraToText(raw: unknown): string {
  const n = normalizeStored(raw);
  return n === null ? '' : n.toFixed(2);
}

export function jobExtrasToTexts(source: Partial<Record<JobExtraField, unknown>> | null | undefined): JobExtraTexts {
  return {
    extra_customer_price: jobExtraToText(source?.extra_customer_price),
    extra_technician_pay: jobExtraToText(source?.extra_technician_pay),
  };
}

export type JobExtrasParse =
  | { ok: true; values: Partial<JobExtras> }
  | { ok: false; field: JobExtraField };

/**
 * Parses the form texts. With `initial` given only changed fields are returned, so saving other
 * job fields never rewrites the amounts. Without it (create) only non-empty fields are returned.
 */
export function parseJobExtraTexts(texts: JobExtraTexts, initial?: JobExtraTexts): JobExtrasParse {
  const values: Partial<JobExtras> = {};
  for (const field of JOB_EXTRA_FIELDS) {
    const text = texts[field].trim();
    if (initial ? text === initial[field].trim() : text === '') continue;
    const parsed = parseAmount(parseAmountInput(text), field);
    if (!parsed.ok) return { ok: false, field };
    values[field] = parsed.value;
  }
  return { ok: true, values };
}

const TEST_IDS: Record<JobExtraField, string> = {
  extra_customer_price: 'extra-customer-price',
  extra_technician_pay: 'extra-technician-pay',
};

const LABEL_KEYS: Record<JobExtraField, string> = {
  extra_customer_price: 'jobExtras_customerPrice',
  extra_technician_pay: 'jobExtras_technicianPay',
};

type Props = {
  values: JobExtraTexts;
  onChange: (field: JobExtraField, value: string) => void;
  idPrefix?: string;
  disabled?: boolean;
};

export function JobExtraAmounts({ values, onChange, idPrefix = 'job', disabled }: Props) {
  const t = useTranslations();
  return (
    <div className="space-y-3 rounded-md border border-border p-4" data-testid="job-extra-amounts">
      <div>
        <p className="text-sm font-medium">{t('jobExtras_title')}</p>
        <p className="text-xs text-muted-foreground mt-1">{t('jobExtras_help')}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {JOB_EXTRA_FIELDS.map((field) => {
          const inputId = `${idPrefix}-${TEST_IDS[field]}`;
          const preview = parseAmount(parseAmountInput(values[field]), field);
          return (
            <div key={field} className="space-y-2">
              <Label htmlFor={inputId}>{t(LABEL_KEYS[field])}</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                <Input
                  id={inputId}
                  name={field}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  autoComplete="off"
                  spellCheck={false}
                  className="pl-7"
                  placeholder="0.00…"
                  value={values[field]}
                  disabled={disabled}
                  onChange={(e) => onChange(field, e.target.value)}
                  data-testid={TEST_IDS[field]}
                />
              </div>
              {preview.ok && preview.value !== null && (
                <p className="text-xs text-muted-foreground" data-testid={`${TEST_IDS[field]}-display`}>
                  {formatUsd(preview.value)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
