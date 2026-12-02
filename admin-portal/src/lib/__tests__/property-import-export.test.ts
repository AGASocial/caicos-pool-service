import { createHash } from 'crypto';
import ExcelJS from 'exceljs';
import enMessages from '../../../messages/en.json';
import esMessages from '../../../messages/es.json';
import {
  buildPropertiesCsv,
  buildPropertiesXlsx,
  neutralizeCellText,
} from '@/lib/property-export';
import {
  computeImportPreviewToken,
  MAX_IMPORT_ROWS,
  parseCsvBuffer,
  parseXlsxBuffer,
  SpreadsheetParseError,
  SUPPORTED_IMPORT_COLUMNS,
  validateAndPlanImport,
  type StoredPropertyRow,
} from '@/lib/property-import';

const PROP_A: StoredPropertyRow = {
  id: '11111111-1111-1111-1111-111111111111',
  customer_name: 'QA Property A',
  address: '100 QA Way',
  customer_email: 'qa-a@example.test',
  customer_phone: '555-0100',
  city: 'Austin',
  state: 'TX',
  zip: '78701',
  is_active: true,
  pool_type: 'residential',
  pool_surface: 'plaster',
  equipment_notes: 'Salt cell',
  notes: 'Gate west',
  customer_price: 45,
  technician_pay: 20.5,
};

const PROP_B: StoredPropertyRow = {
  id: '22222222-2222-2222-2222-222222222222',
  customer_name: 'QA Property B',
  address: '200 QA Blvd',
  customer_email: null,
  customer_phone: null,
  city: null,
  state: null,
  zip: null,
  is_active: false,
  pool_type: null,
  pool_surface: null,
  equipment_notes: null,
  notes: null,
  customer_price: null,
  technician_pay: 0,
};

describe('KAN-160 property export & import helpers', () => {
  describe('AC-1: export formats, BOM/CRLF, formula neutralization, sheets', () => {
    it('exports CSV with UTF-8 BOM, CRLF, supported columns only, and formula neutralization', () => {
      const dangerous: StoredPropertyRow = {
        ...PROP_A,
        customer_name: '=SUM(A1:A2)',
        notes: '+cmd|calc',
        equipment_notes: '-1+1',
        city: '@mention',
      };
      const csv = buildPropertiesCsv([dangerous]);
      expect(csv.startsWith('\uFEFF')).toBe(true);
      expect(csv.includes('\r\n')).toBe(true);
      const lines = csv.slice(1).trimEnd().split('\r\n');
      expect(lines[0]).toBe(SUPPORTED_IMPORT_COLUMNS.join(','));
      expect(lines[0]).not.toContain('gate_code');
      expect(lines[0]).not.toContain('is_shared');
      expect(lines[1]).toContain("'=SUM(A1:A2)");
      expect(lines[1]).toContain("'+cmd|calc");
      expect(lines[1]).toContain("'-1+1");
      expect(lines[1]).toContain("'@mention");
      expect(neutralizeCellText('Normal')).toBe('Normal');
    });

    it('exports XLSX with Properties sheet first and Instructions sheet second', async () => {
      const buf = await buildPropertiesXlsx([PROP_A, PROP_B]);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as Parameters<typeof wb.xlsx.load>[0]);
      expect(wb.worksheets.map((s) => s.name)).toEqual(['Properties', 'Instructions']);
      const sheet = wb.getWorksheet('Properties')!;
      const headerRow = sheet.getRow(1);
      const headers = SUPPORTED_IMPORT_COLUMNS.map((_, idx) => headerRow.getCell(idx + 1).value);
      expect(headers).toEqual([...SUPPORTED_IMPORT_COLUMNS]);
      expect(sheet.getRow(2).getCell(14).value).toBe(45);
      expect(sheet.getRow(3).getCell(14).value).toBeNull();
      expect(sheet.getRow(3).getCell(15).value).toBe(0);
    });
  });

  describe('AC-2: round-trip export -> import is a no-op', () => {
    it('re-importing an unmodified CSV export produces 0 errors and 0 changes', () => {
      const csv = buildPropertiesCsv([PROP_A, PROP_B]);
      const parsed = parseCsvBuffer(Buffer.from(csv, 'utf8'));
      const existing = new Map([
        [PROP_A.id, PROP_A],
        [PROP_B.id, PROP_B],
      ]);
      const preview = validateAndPlanImport(parsed, existing);
      expect(preview.errors).toEqual([]);
      expect(preview.changes).toEqual([]);
      expect(preview.plannedRows).toEqual([]);
      expect(preview.summary).toEqual({
        totalRows: 2,
        validChangesCount: 0,
        errorRowsCount: 0,
        unchangedCount: 2,
      });
    });

    it('re-importing an unmodified XLSX export produces 0 errors and 0 changes', async () => {
      const buf = await buildPropertiesXlsx([PROP_A, PROP_B]);
      const parsed = await parseXlsxBuffer(buf);
      const existing = new Map([
        [PROP_A.id, PROP_A],
        [PROP_B.id, PROP_B],
      ]);
      const preview = validateAndPlanImport(parsed, existing);
      expect(preview.errors).toEqual([]);
      expect(preview.changes).toEqual([]);
      expect(preview.plannedRows).toEqual([]);
      expect(preview.summary.unchangedCount).toBe(2);
    });
  });

  describe('AC-3 & AC-4: validation, blank vs CLEAR, $0.00 vs null, unknown columns', () => {
    const existing = new Map([
      [PROP_A.id, PROP_A],
      [PROP_B.id, PROP_B],
    ]);

    it('leaves blank cells unchanged, clears nullable fields on CLEAR, and treats 0.00 as a valid price', () => {
      const csv = [
        'property_id,customer_name,notes,customer_price,technician_pay,custom_col',
        `${PROP_A.id},,clear,0.00,CLEAR,ignored_val`,
      ].join('\r\n');
      const parsed = parseCsvBuffer(Buffer.from(csv, 'utf8'));
      const preview = validateAndPlanImport(parsed, existing);
      expect(preview.warnings.unknownColumns).toEqual(['custom_col']);
      expect(preview.errors).toEqual([]);
      expect(preview.plannedRows).toEqual([
        {
          property_id: PROP_A.id,
          patch: {
            notes: null,
            customer_price: 0,
            technician_pay: null,
          },
        },
      ]);
    });

    it('reports per-row errors for invalid prices, enums, booleans, required CLEAR, unknown/duplicate IDs', () => {
      const csv = [
        'property_id,customer_name,address,is_active,pool_type,pool_surface,customer_price',
        `${PROP_A.id},CLEAR,CLEAR,CLEAR,olympic,marble,-5`,
        `99999999-9999-9999-9999-999999999999,QA Unknown,1 Way,true,,,10`,
        `${PROP_B.id},QA B,2 Way,maybe,,,12.345`,
        `${PROP_B.id},QA B Dup,2 Way,true,,,10`,
      ].join('\n');
      const parsed = parseCsvBuffer(Buffer.from(csv, 'utf8'));
      const preview = validateAndPlanImport(parsed, existing);
      expect(preview.summary.validChangesCount).toBe(0);
      expect(preview.summary.errorRowsCount).toBe(4);

      const row2Codes = preview.errors.filter((e) => e.row === 2).map((e) => `${e.field}:${e.code}`);
      expect(row2Codes).toEqual([
        'customer_name:REQUIRED_FIELD_CLEARED',
        'address:REQUIRED_FIELD_CLEARED',
        'is_active:REQUIRED_FIELD_CLEARED',
        'pool_type:INVALID_ENUM',
        'pool_surface:INVALID_ENUM',
        'customer_price:INVALID_PRICE',
      ]);

      expect(preview.errors.find((e) => e.row === 3)).toMatchObject({
        field: 'property_id',
        code: 'UNKNOWN_PROPERTY',
        message: 'Unknown property',
      });

      const dupRows = preview.errors.filter((e) => e.code === 'DUPLICATE_PROPERTY_ID').map((e) => e.row);
      expect(dupRows).toEqual([4, 5]);
    });
  });

  describe('AC-5: file structure & row cap', () => {
    it('throws SpreadsheetParseError when property_id header is missing', () => {
      const csv = 'customer_name,address\nQA A,100 Way\n';
      expect(() => parseCsvBuffer(Buffer.from(csv, 'utf8'))).toThrow(SpreadsheetParseError);
    });

    it('throws SpreadsheetParseError when data rows exceed MAX_IMPORT_ROWS', () => {
      const lines = ['property_id'];
      for (let i = 0; i <= MAX_IMPORT_ROWS; i++) {
        lines.push(PROP_A.id);
      }
      expect(() => parseCsvBuffer(Buffer.from(lines.join('\n'), 'utf8'))).toThrow(
        SpreadsheetParseError,
      );
    });
  });

  describe('Token matches SQL apply_property_spreadsheet_import algorithm', () => {
    it('produces the exact sha256 hex matching Postgres concat_ws + COLLATE C', () => {
      const token = computeImportPreviewToken([PROP_B, PROP_A]);
      const lineA = [
        PROP_A.id,
        'QA Property A',
        '100 QA Way',
        'qa-a@example.test',
        '555-0100',
        'Austin',
        'TX',
        '78701',
        'true',
        'residential',
        'plaster',
        'Salt cell',
        'Gate west',
        '45.00',
        '20.50',
      ].join('|');
      const lineB = [
        PROP_B.id,
        'QA Property B',
        '200 QA Blvd',
        '',
        '',
        '',
        '',
        '',
        'false',
        '',
        '',
        '',
        '',
        'null',
        '0.00',
      ].join('|');
      const expected = createHash('sha256')
        .update(`${lineA}\n${lineB}`, 'utf8')
        .digest('hex');
      expect(token).toBe(expected);
    });
  });

  describe('AC-12: i18n parity for propertyImport_*, propertyExport_*, pricing_source_import', () => {
    it('has matching keys in en.json and es.json', () => {
      const isKan160Key = (k: string) =>
        k.startsWith('propertyImport_') ||
        k.startsWith('propertyExport_') ||
        k === 'pricing_source_import';

      const enKeys = Object.keys(enMessages).filter(isKan160Key).sort();
      const esKeys = Object.keys(esMessages).filter(isKan160Key).sort();
      expect(enKeys.length).toBeGreaterThan(20);
      expect(esKeys).toEqual(enKeys);
    });
  });
});
