/**
 * KAN-160: Excel / CSV import of properties and prices — parsing, validation, diffing,
 * and canonical preview-token fingerprinting.
 *
 * Server-only when using parseSpreadsheetBuffer (uses exceljs + Node crypto).
 */
import { createHash } from 'crypto';
import ExcelJS from 'exceljs';
import {
  amountsEqual,
  normalizeStored,
  parseAmount,
  toCents,
  type PriceAmount,
} from '@/lib/property-pricing';

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPORT_ROWS = 5000;

export const SUPPORTED_IMPORT_COLUMNS = [
  'property_id',
  'customer_name',
  'address',
  'customer_email',
  'customer_phone',
  'city',
  'state',
  'zip',
  'is_active',
  'pool_type',
  'pool_surface',
  'equipment_notes',
  'notes',
  'customer_price',
  'technician_pay',
] as const;

export type SupportedImportColumn = (typeof SUPPORTED_IMPORT_COLUMNS)[number];
export type PatchableImportColumn = Exclude<SupportedImportColumn, 'property_id'>;

const SUPPORTED_SET = new Set<string>(SUPPORTED_IMPORT_COLUMNS);

export const POOL_TYPES = ['residential', 'commercial', 'spa', 'other'] as const;
export const POOL_SURFACES = ['plaster', 'pebble', 'tile', 'vinyl', 'fiberglass', 'other'] as const;

const POOL_TYPE_SET = new Set<string>(POOL_TYPES);
const POOL_SURFACE_SET = new Set<string>(POOL_SURFACES);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PROPERTIES_SELECT_COLUMNS = [
  'id',
  'customer_name',
  'address',
  'customer_email',
  'customer_phone',
  'city',
  'state',
  'zip',
  'is_active',
  'pool_type',
  'pool_surface',
  'equipment_notes',
  'notes',
  'customer_price',
  'technician_pay',
].join(', ');

export type StoredPropertyRow = {
  id: string;
  customer_name: string;
  address: string;
  customer_email: string | null;
  customer_phone: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  is_active: boolean;
  pool_type: string | null;
  pool_surface: string | null;
  equipment_notes: string | null;
  notes: string | null;
  customer_price: PriceAmount;
  technician_pay: PriceAmount;
};

export type RawCellValue = string | number | boolean | null | undefined | { __formulaError: true };

export type ParsedSpreadsheetRow = {
  /** 1-based spreadsheet row number (row 1 is header; first data row is 2). */
  rowNumber: number;
  cells: Partial<Record<SupportedImportColumn, RawCellValue>>;
};

export type ParsedSpreadsheet = {
  headers: string[];
  unknownColumns: string[];
  rows: ParsedSpreadsheetRow[];
};

export type ImportRowErrorCode =
  | 'UNKNOWN_PROPERTY'
  | 'DUPLICATE_PROPERTY_ID'
  | 'REQUIRED_FIELD_CLEARED'
  | 'INVALID_PRICE'
  | 'INVALID_BOOLEAN'
  | 'INVALID_ENUM'
  | 'FORMULA_ERROR';

export type ImportRowError = {
  row: number;
  property_id: string | null;
  field: SupportedImportColumn;
  code: ImportRowErrorCode;
  message: string;
};

export type FieldDiff = {
  field: PatchableImportColumn;
  old_value: string | number | boolean | null;
  new_value: string | number | boolean | null;
};

export type ImportChange = {
  row: number;
  property_id: string;
  customer_name: string;
  address: string;
  fields: FieldDiff[];
};

export type PropertyPatch = Partial<{
  customer_name: string;
  address: string;
  customer_email: string | null;
  customer_phone: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  is_active: boolean;
  pool_type: string | null;
  pool_surface: string | null;
  equipment_notes: string | null;
  notes: string | null;
  customer_price: number | null;
  technician_pay: number | null;
}>;

export type PlannedImportRow = {
  property_id: string;
  patch: PropertyPatch;
};

export type ImportPreviewResult = {
  preview_token: string;
  summary: {
    totalRows: number;
    validChangesCount: number;
    errorRowsCount: number;
    unchangedCount: number;
  };
  warnings: {
    unknownColumns: string[];
  };
  errors: ImportRowError[];
  changes: ImportChange[];
  plannedRows: PlannedImportRow[];
};

export class SpreadsheetParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpreadsheetParseError';
  }
}

export function normalizeHeader(raw: unknown): string {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .trim();
}

export function normalizeStoredProperty(row: Record<string, unknown>): StoredPropertyRow {
  return {
    id: String(row.id),
    customer_name: String(row.customer_name ?? ''),
    address: String(row.address ?? ''),
    customer_email: row.customer_email == null ? null : String(row.customer_email),
    customer_phone: row.customer_phone == null ? null : String(row.customer_phone),
    city: row.city == null ? null : String(row.city),
    state: row.state == null ? null : String(row.state),
    zip: row.zip == null ? null : String(row.zip),
    is_active: Boolean(row.is_active),
    pool_type: row.pool_type == null ? null : String(row.pool_type),
    pool_surface: row.pool_surface == null ? null : String(row.pool_surface),
    equipment_notes: row.equipment_notes == null ? null : String(row.equipment_notes),
    notes: row.notes == null ? null : String(row.notes),
    customer_price: normalizeStored(row.customer_price),
    technician_pay: normalizeStored(row.technician_pay),
  };
}

/**
 * RFC 4180 CSV parser (UTF-8, optional BOM, handles quoted fields, escaped quotes,
 * embedded newlines, CRLF and LF).
 */
export function parseCsvRecords(text: string): string[][] {
  const input = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new SpreadsheetParseError('Malformed CSV: unclosed quote');
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }

  return records;
}

function isRowEmpty(values: RawCellValue[]): boolean {
  return values.every((v) => {
    if (v === null || v === undefined) return true;
    if (typeof v === 'object' && '__formulaError' in v) return false;
    return String(v).trim() === '';
  });
}

function buildParsedFromMatrix(
  headerRow: unknown[],
  dataRows: Array<{ rowNumber: number; values: RawCellValue[] }>,
): ParsedSpreadsheet {
  const headers = headerRow.map(normalizeHeader);
  if (!headers.includes('property_id')) {
    throw new SpreadsheetParseError('Missing required column header: property_id');
  }

  const unknownColumns: string[] = [];
  const columnMap: Array<{ index: number; col: SupportedImportColumn }> = [];
  const seenSupported = new Set<string>();

  headers.forEach((h, idx) => {
    if (!h) return;
    if (SUPPORTED_SET.has(h)) {
      if (!seenSupported.has(h)) {
        seenSupported.add(h);
        columnMap.push({ index: idx, col: h as SupportedImportColumn });
      }
    } else if (!unknownColumns.includes(h)) {
      unknownColumns.push(h);
    }
  });

  const rows: ParsedSpreadsheetRow[] = [];
  for (const dr of dataRows) {
    if (isRowEmpty(dr.values)) continue;
    const cells: Partial<Record<SupportedImportColumn, RawCellValue>> = {};
    for (const { index, col } of columnMap) {
      cells[col] = dr.values[index];
    }
    rows.push({ rowNumber: dr.rowNumber, cells });
    if (rows.length > MAX_IMPORT_ROWS) {
      throw new SpreadsheetParseError(`File exceeds the maximum of ${MAX_IMPORT_ROWS} data rows`);
    }
  }

  return { headers, unknownColumns, rows };
}

export function parseCsvBuffer(buffer: Buffer): ParsedSpreadsheet {
  const text = buffer.toString('utf8');
  const records = parseCsvRecords(text);
  if (records.length === 0) {
    throw new SpreadsheetParseError('Spreadsheet file is empty');
  }
  const [headerRow, ...rest] = records;
  const dataRows = rest.map((values, idx) => ({
    rowNumber: idx + 2,
    values: values as RawCellValue[],
  }));
  return buildParsedFromMatrix(headerRow, dataRows);
}

function unwrapExcelCellValue(val: ExcelJS.CellValue): RawCellValue {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === 'object') {
    if ('error' in val && val.error !== undefined) {
      return { __formulaError: true };
    }
    if ('formula' in val || 'sharedFormula' in val) {
      const result = (val as { result?: ExcelJS.CellValue }).result;
      if (result === undefined) return { __formulaError: true };
      return unwrapExcelCellValue(result);
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text ?? '').join('');
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text;
    }
  }
  return String(val);
}

export async function parseXlsxBuffer(buffer: Buffer): Promise<ParsedSpreadsheet> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);
  } catch {
    throw new SpreadsheetParseError('Unable to read .xlsx file. Make sure it is a valid Excel workbook.');
  }

  const sheet = wb.getWorksheet('Properties') ?? wb.worksheets[0];
  if (!sheet || sheet.rowCount === 0) {
    throw new SpreadsheetParseError('Workbook contains no data');
  }

  const headerExcelRow = sheet.getRow(1);
  const colCount = Math.max(headerExcelRow.cellCount, sheet.columnCount);
  const headerRow: unknown[] = [];
  for (let c = 1; c <= colCount; c++) {
    headerRow.push(unwrapExcelCellValue(headerExcelRow.getCell(c).value));
  }

  const dataRows: Array<{ rowNumber: number; values: RawCellValue[] }> = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const excelRow = sheet.getRow(r);
    const values: RawCellValue[] = [];
    for (let c = 1; c <= colCount; c++) {
      values.push(unwrapExcelCellValue(excelRow.getCell(c).value));
    }
    dataRows.push({ rowNumber: r, values });
  }

  return buildParsedFromMatrix(headerRow, dataRows);
}

export function detectSpreadsheetFormat(
  filename: string,
  mimeType: string,
): 'xlsx' | 'csv' | null {
  const lower = filename.toLowerCase().trim();
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.csv')) return 'csv';
  const mime = mimeType.toLowerCase().trim();
  if (mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  if (mime === 'text/csv' || mime === 'application/csv') return 'csv';
  return null;
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  format: 'xlsx' | 'csv',
): Promise<ParsedSpreadsheet> {
  if (buffer.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new SpreadsheetParseError('File exceeds the 2 MB size limit');
  }
  if (buffer.byteLength === 0) {
    throw new SpreadsheetParseError('Spreadsheet file is empty');
  }
  return format === 'xlsx' ? parseXlsxBuffer(buffer) : parseCsvBuffer(buffer);
}

function isFormulaError(val: RawCellValue): val is { __formulaError: true } {
  return typeof val === 'object' && val !== null && '__formulaError' in val;
}

function isBlankCell(val: RawCellValue): boolean {
  if (val === null || val === undefined) return true;
  if (isFormulaError(val)) return false;
  return String(val).trim() === '';
}

function isClearSentinel(val: RawCellValue): boolean {
  if (typeof val !== 'string') return false;
  return val.trim().toUpperCase() === 'CLEAR';
}

function parseBooleanCell(val: RawCellValue): { ok: true; value: boolean } | { ok: false } {
  if (typeof val === 'boolean') return { ok: true, value: val };
  if (typeof val === 'number') {
    if (val === 1) return { ok: true, value: true };
    if (val === 0) return { ok: true, value: false };
    return { ok: false };
  }
  const s = String(val).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return { ok: true, value: true };
  if (s === 'false' || s === '0' || s === 'no') return { ok: true, value: false };
  return { ok: false };
}

function parsePriceCell(
  val: RawCellValue,
  field: 'customer_price' | 'technician_pay',
): { ok: true; value: PriceAmount } | { ok: false; message: string } {
  if (isClearSentinel(val)) return { ok: true, value: null };
  if (typeof val === 'number') {
    const parsed = parseAmount(val, field);
    return parsed.ok ? { ok: true, value: parsed.value } : { ok: false, message: parsed.error };
  }
  const trimmed = String(val).trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
    return { ok: false, message: 'Invalid price (must be >= 0 with at most 2 decimals)' };
  }
  const parsed = parseAmount(Number(trimmed), field);
  return parsed.ok ? { ok: true, value: parsed.value } : { ok: false, message: parsed.error };
}

/**
 * Canonical sha256 hex fingerprint of the targeted properties' current supported columns.
 * MUST match `public.apply_property_spreadsheet_import` in
 * `supabase/migrations/20261202180000_property_spreadsheet_import.sql`.
 */
export function computeImportPreviewToken(rows: ReadonlyArray<StoredPropertyRow>): string {
  const canonical = [...rows]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((r) => {
      const cpCents = r.customer_price === null ? null : toCents(r.customer_price);
      const tpCents = r.technician_pay === null ? null : toCents(r.technician_pay);
      return [
        r.id,
        r.customer_name ?? '',
        r.address ?? '',
        r.customer_email ?? '',
        r.customer_phone ?? '',
        r.city ?? '',
        r.state ?? '',
        r.zip ?? '',
        r.is_active ? 'true' : 'false',
        r.pool_type ?? '',
        r.pool_surface ?? '',
        r.equipment_notes ?? '',
        r.notes ?? '',
        cpCents === null ? 'null' : (cpCents / 100).toFixed(2),
        tpCents === null ? 'null' : (tpCents / 100).toFixed(2),
      ].join('|');
    })
    .join('\n');

  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Collect valid-looking UUIDs from parsed rows so the route can fetch only those
 * properties for the caller's company.
 */
export function extractCandidatePropertyIds(rows: ReadonlyArray<ParsedSpreadsheetRow>): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    const raw = row.cells.property_id;
    if (raw === null || raw === undefined || isFormulaError(raw)) continue;
    const trimmed = String(raw).trim();
    if (UUID_RE.test(trimmed)) {
      ids.add(trimmed.toLowerCase());
    }
  }
  return Array.from(ids);
}

const NULLABLE_TEXT_FIELDS: ReadonlyArray<
  'customer_email' | 'customer_phone' | 'city' | 'state' | 'zip' | 'equipment_notes' | 'notes'
> = ['customer_email', 'customer_phone', 'city', 'state', 'zip', 'equipment_notes', 'notes'];

/**
 * Validates every row against `existingById` (keyed by lowercased property UUID),
 * computes per-row errors, planned changes, and the `preview_token`.
 */
export function validateAndPlanImport(
  parsed: ParsedSpreadsheet,
  existingById: ReadonlyMap<string, StoredPropertyRow>,
): ImportPreviewResult {
  const errors: ImportRowError[] = [];
  const changes: ImportChange[] = [];
  const plannedRows: PlannedImportRow[] = [];
  const targetedDbRows: StoredPropertyRow[] = [];

  // 1. Detect duplicate property_id across the entire file.
  const idCounts = new Map<string, number>();
  for (const row of parsed.rows) {
    const raw = row.cells.property_id;
    if (raw === null || raw === undefined || isFormulaError(raw)) continue;
    const trimmed = String(raw).trim().toLowerCase();
    if (UUID_RE.test(trimmed)) {
      idCounts.set(trimmed, (idCounts.get(trimmed) ?? 0) + 1);
    }
  }

  let errorRowsCount = 0;
  let unchangedCount = 0;

  for (const row of parsed.rows) {
    const rowErrors: ImportRowError[] = [];
    const rawId = row.cells.property_id;

    if (isFormulaError(rawId)) {
      rowErrors.push({
        row: row.rowNumber,
        property_id: null,
        field: 'property_id',
        code: 'FORMULA_ERROR',
        message: 'Formula cell could not be evaluated',
      });
      errors.push(...rowErrors);
      errorRowsCount++;
      continue;
    }

    const idStr = rawId === null || rawId === undefined ? '' : String(rawId).trim();
    const idLower = idStr.toLowerCase();

    if (!idStr || !UUID_RE.test(idStr)) {
      rowErrors.push({
        row: row.rowNumber,
        property_id: idStr || null,
        field: 'property_id',
        code: 'UNKNOWN_PROPERTY',
        message: 'Unknown property',
      });
      errors.push(...rowErrors);
      errorRowsCount++;
      continue;
    }

    if ((idCounts.get(idLower) ?? 0) > 1) {
      rowErrors.push({
        row: row.rowNumber,
        property_id: idStr,
        field: 'property_id',
        code: 'DUPLICATE_PROPERTY_ID',
        message: 'Duplicate property_id in file',
      });
      errors.push(...rowErrors);
      errorRowsCount++;
      continue;
    }

    const current = existingById.get(idLower);
    if (!current) {
      rowErrors.push({
        row: row.rowNumber,
        property_id: idStr,
        field: 'property_id',
        code: 'UNKNOWN_PROPERTY',
        message: 'Unknown property',
      });
      errors.push(...rowErrors);
      errorRowsCount++;
      continue;
    }

    const patch: PropertyPatch = {};
    const fieldDiffs: FieldDiff[] = [];

    // Required text fields: customer_name, address
    for (const field of ['customer_name', 'address'] as const) {
      const raw = row.cells[field];
      if (isFormulaError(raw)) {
        rowErrors.push({
          row: row.rowNumber,
          property_id: current.id,
          field,
          code: 'FORMULA_ERROR',
          message: 'Formula cell could not be evaluated',
        });
        continue;
      }
      if (isBlankCell(raw)) continue;
      if (isClearSentinel(raw)) {
        rowErrors.push({
          row: row.rowNumber,
          property_id: current.id,
          field,
          code: 'REQUIRED_FIELD_CLEARED',
          message: 'Required field cannot be cleared',
        });
        continue;
      }
      const nextVal = String(raw).trim();
      if (nextVal !== current[field]) {
        patch[field] = nextVal;
        fieldDiffs.push({ field, old_value: current[field], new_value: nextVal });
      }
    }

    // Nullable text fields
    for (const field of NULLABLE_TEXT_FIELDS) {
      const raw = row.cells[field];
      if (isFormulaError(raw)) {
        rowErrors.push({
          row: row.rowNumber,
          property_id: current.id,
          field,
          code: 'FORMULA_ERROR',
          message: 'Formula cell could not be evaluated',
        });
        continue;
      }
      if (isBlankCell(raw)) continue;
      const nextVal = isClearSentinel(raw) ? null : String(raw).trim();
      if (nextVal !== current[field]) {
        patch[field] = nextVal;
        fieldDiffs.push({ field, old_value: current[field], new_value: nextVal });
      }
    }

    // is_active (required boolean)
    {
      const raw = row.cells.is_active;
      if (isFormulaError(raw)) {
        rowErrors.push({
          row: row.rowNumber,
          property_id: current.id,
          field: 'is_active',
          code: 'FORMULA_ERROR',
          message: 'Formula cell could not be evaluated',
        });
      } else if (!isBlankCell(raw)) {
        if (isClearSentinel(raw)) {
          rowErrors.push({
            row: row.rowNumber,
            property_id: current.id,
            field: 'is_active',
            code: 'REQUIRED_FIELD_CLEARED',
            message: 'Required field cannot be cleared',
          });
        } else {
          const parsedBool = parseBooleanCell(raw);
          if (!parsedBool.ok) {
            rowErrors.push({
              row: row.rowNumber,
              property_id: current.id,
              field: 'is_active',
              code: 'INVALID_BOOLEAN',
              message: 'Invalid boolean (use true/false, 1/0, or yes/no)',
            });
          } else if (parsedBool.value !== current.is_active) {
            patch.is_active = parsedBool.value;
            fieldDiffs.push({
              field: 'is_active',
              old_value: current.is_active,
              new_value: parsedBool.value,
            });
          }
        }
      }
    }

    // Enum fields: pool_type, pool_surface
    for (const [field, allowedSet, allowedList] of [
      ['pool_type', POOL_TYPE_SET, POOL_TYPES],
      ['pool_surface', POOL_SURFACE_SET, POOL_SURFACES],
    ] as const) {
      const raw = row.cells[field];
      if (isFormulaError(raw)) {
        rowErrors.push({
          row: row.rowNumber,
          property_id: current.id,
          field,
          code: 'FORMULA_ERROR',
          message: 'Formula cell could not be evaluated',
        });
        continue;
      }
      if (isBlankCell(raw)) continue;
      if (isClearSentinel(raw)) {
        if (current[field] !== null) {
          patch[field] = null;
          fieldDiffs.push({ field, old_value: current[field], new_value: null });
        }
        continue;
      }
      const lower = String(raw).trim().toLowerCase();
      if (!allowedSet.has(lower)) {
        rowErrors.push({
          row: row.rowNumber,
          property_id: current.id,
          field,
          code: 'INVALID_ENUM',
          message: `Invalid ${field} (allowed: ${allowedList.join(', ')})`,
        });
        continue;
      }
      if (lower !== current[field]) {
        patch[field] = lower;
        fieldDiffs.push({ field, old_value: current[field], new_value: lower });
      }
    }

    // Price fields: customer_price, technician_pay
    for (const field of ['customer_price', 'technician_pay'] as const) {
      const raw = row.cells[field];
      if (isFormulaError(raw)) {
        rowErrors.push({
          row: row.rowNumber,
          property_id: current.id,
          field,
          code: 'FORMULA_ERROR',
          message: 'Formula cell could not be evaluated',
        });
        continue;
      }
      if (isBlankCell(raw)) continue;
      const parsedPrice = parsePriceCell(raw, field);
      if (!parsedPrice.ok) {
        rowErrors.push({
          row: row.rowNumber,
          property_id: current.id,
          field,
          code: 'INVALID_PRICE',
          message: parsedPrice.message,
        });
        continue;
      }
      if (!amountsEqual(current[field], parsedPrice.value)) {
        patch[field] = parsedPrice.value;
        fieldDiffs.push({
          field,
          old_value: current[field],
          new_value: parsedPrice.value,
        });
      }
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
      errorRowsCount++;
      continue;
    }

    if (fieldDiffs.length === 0) {
      unchangedCount++;
      continue;
    }

    changes.push({
      row: row.rowNumber,
      property_id: current.id,
      customer_name: current.customer_name,
      address: current.address,
      fields: fieldDiffs,
    });
    plannedRows.push({ property_id: current.id, patch });
    targetedDbRows.push(current);
  }

  return {
    preview_token: computeImportPreviewToken(targetedDbRows),
    summary: {
      totalRows: parsed.rows.length,
      validChangesCount: plannedRows.length,
      errorRowsCount,
      unchangedCount,
    },
    warnings: {
      unknownColumns: parsed.unknownColumns,
    },
    errors,
    changes,
    plannedRows,
  };
}

/**
 * Validates the JSON payload sent to POST /api/properties/import/apply.
 */
export function parseApplyPayload(
  body: unknown,
): { ok: true; preview_token: string; rows: PlannedImportRow[] } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid JSON body' };
  }
  const source = body as Record<string, unknown>;
  if (typeof source.preview_token !== 'string' || source.preview_token.trim() === '') {
    return { ok: false, error: 'preview_token is required' };
  }
  if (!Array.isArray(source.rows) || source.rows.length === 0) {
    return { ok: false, error: 'rows must be a non-empty array' };
  }
  if (source.rows.length > MAX_IMPORT_ROWS) {
    return { ok: false, error: `rows exceeds maximum of ${MAX_IMPORT_ROWS}` };
  }

  const seenIds = new Set<string>();
  const rows: PlannedImportRow[] = [];

  for (const item of source.rows) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Each row must be an object' };
    }
    const rec = item as Record<string, unknown>;
    if (typeof rec.property_id !== 'string' || !UUID_RE.test(rec.property_id)) {
      return { ok: false, error: 'Each row must have a valid property_id UUID' };
    }
    const idLower = rec.property_id.toLowerCase();
    if (seenIds.has(idLower)) {
      return { ok: false, error: 'Duplicate property_id in apply payload' };
    }
    seenIds.add(idLower);

    if (!rec.patch || typeof rec.patch !== 'object' || Array.isArray(rec.patch)) {
      return { ok: false, error: 'Each row must include a patch object' };
    }
    const patchEntries = Object.entries(rec.patch as Record<string, unknown>);
    if (patchEntries.length === 0) {
      return { ok: false, error: 'Each row patch must contain at least one field' };
    }
    const cleanPatch: Record<string, unknown> = {};
    for (const [k, v] of patchEntries) {
      if (k === 'property_id' || !SUPPORTED_SET.has(k)) {
        return { ok: false, error: `Unsupported patch field: ${k}` };
      }
      if (k === 'customer_price' || k === 'technician_pay') {
        const parsedPrice = parseAmount(v, k);
        if (!parsedPrice.ok) return { ok: false, error: parsedPrice.error };
        cleanPatch[k] = parsedPrice.value;
      } else {
        cleanPatch[k] = v;
      }
    }
    rows.push({ property_id: rec.property_id, patch: cleanPatch as PropertyPatch });
  }

  return { ok: true, preview_token: source.preview_token, rows };
}
