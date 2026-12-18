export type SystemStatusSeverity = 'info' | 'warning' | 'critical';

export type SystemStatusRow = {
  id: string;
  active: boolean;
  severity: SystemStatusSeverity;
  message_en: string;
  message_es: string;
  link_url: string | null;
  starts_at: string;
  ends_at: string | null;
};

const SEVERITY_RANK: Record<SystemStatusSeverity, number> = {
  info: 1,
  warning: 2,
  critical: 3,
};

/** Pick highest severity, then newest starts_at (spec edge case). */
export function pickEffectiveStatus(rows: SystemStatusRow[]): SystemStatusRow | null {
  if (!rows.length) return null;
  return [...rows].sort((a, b) => {
    const sev = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sev !== 0) return sev;
    return new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime();
  })[0];
}

export function messageForLocale(row: SystemStatusRow, locale: string): string {
  return locale.startsWith('es') ? row.message_es : row.message_en;
}
