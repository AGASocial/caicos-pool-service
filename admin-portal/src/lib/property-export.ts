/**
 * KAN-160: Server-only property spreadsheet export (.xlsx and .csv).
 * Import from API routes (Node runtime) only — never from client components.
 */
import ExcelJS from 'exceljs';
import { toCents } from '@/lib/property-pricing';
import { SUPPORTED_IMPORT_COLUMNS, type StoredPropertyRow } from '@/lib/property-import';

const MONEY_FORMAT = '"$"#,##0.00';
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection on text cells starting with =, +, -, @, tab, or CR.
 */
export function neutralizeCellText(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatCsvPrice(value: number | null): string {
  if (value === null) return '';
  const cents = toCents(value);
  return cents === null ? '' : (cents / 100).toFixed(2);
}

/**
 * Builds an RFC 4180 CSV with UTF-8 BOM, CRLF line endings, and formula neutralization.
 */
export function buildPropertiesCsv(rows: ReadonlyArray<StoredPropertyRow>): string {
  const lines: string[] = [SUPPORTED_IMPORT_COLUMNS.join(',')];

  for (const r of rows) {
    const cells = [
      r.id,
      neutralizeCellText(r.customer_name),
      neutralizeCellText(r.address),
      neutralizeCellText(r.customer_email),
      neutralizeCellText(r.customer_phone),
      neutralizeCellText(r.city),
      neutralizeCellText(r.state),
      neutralizeCellText(r.zip),
      r.is_active ? 'true' : 'false',
      neutralizeCellText(r.pool_type),
      neutralizeCellText(r.pool_surface),
      neutralizeCellText(r.equipment_notes),
      neutralizeCellText(r.notes),
      formatCsvPrice(r.customer_price),
      formatCsvPrice(r.technician_pay),
    ];
    lines.push(cells.map(escapeCsvField).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Builds an .xlsx workbook with:
 * - Sheet 1: `Properties` (exact supported columns, bold frozen header, numeric USD price cells)
 * - Sheet 2: `Instructions` (brief usage notes on blank vs CLEAR, ignored on import)
 */
export async function buildPropertiesXlsx(rows: ReadonlyArray<StoredPropertyRow>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Cadenza';

  const sheet = wb.addWorksheet('Properties');
  sheet.addRow([...SUPPORTED_IMPORT_COLUMNS]);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  for (const r of rows) {
    const row = sheet.addRow([
      r.id,
      neutralizeCellText(r.customer_name),
      neutralizeCellText(r.address),
      neutralizeCellText(r.customer_email),
      neutralizeCellText(r.customer_phone),
      neutralizeCellText(r.city),
      neutralizeCellText(r.state),
      neutralizeCellText(r.zip),
      r.is_active ? 'true' : 'false',
      neutralizeCellText(r.pool_type),
      neutralizeCellText(r.pool_surface),
      neutralizeCellText(r.equipment_notes),
      neutralizeCellText(r.notes),
      null,
      null,
    ]);

    if (r.customer_price !== null) {
      const cell = row.getCell(14);
      cell.value = r.customer_price;
      cell.numFmt = MONEY_FORMAT;
    }
    if (r.technician_pay !== null) {
      const cell = row.getCell(15);
      cell.value = r.technician_pay;
      cell.numFmt = MONEY_FORMAT;
    }
  }

  const widths = [38, 24, 32, 26, 18, 16, 10, 12, 12, 14, 14, 28, 28, 16, 16];
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  const instructions = wb.addWorksheet('Instructions');
  instructions.addRow(['Topic', 'Details']);
  instructions.getRow(1).font = { bold: true };
  instructions.addRow([
    'Update-only',
    'Rows are matched strictly by property_id. Do not modify property_id.',
  ]);
  instructions.addRow([
    'Blank cells',
    'Leaving a cell blank keeps the current value unchanged.',
  ]);
  instructions.addRow([
    'Clearing optional fields',
    'Type CLEAR (case-insensitive) to empty an optional field such as customer_price, technician_pay, notes, or contact fields.',
  ]);
  instructions.addRow([
    'Required fields',
    'customer_name, address, and is_active cannot be cleared.',
  ]);
  instructions.addRow([
    'Prices',
    'Enter non-negative USD amounts with at most 2 decimals. 0 or 0.00 sets the price to $0.00.',
  ]);
  instructions.addRow([
    'Limits',
    'Maximum file size: 2 MB. Maximum data rows: 5,000.',
  ]);
  instructions.getColumn(1).width = 24;
  instructions.getColumn(2).width = 90;

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
