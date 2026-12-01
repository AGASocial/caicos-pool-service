/**
 * KAN-158: server-only .xlsx builder for payroll export.
 * Import from the API route (Node runtime) only — never from client components.
 */
import ExcelJS from 'exceljs';
import {
  formatCompletedTime,
  neutralizeSpreadsheetText,
  payrollCsvLabels,
  type PayrollLocale,
  type PayrollRow,
  type PayrollTechnicianTotal,
  type PayrollTotals,
} from '@/lib/payroll-export';

export type PayrollXlsxOptions = {
  locale?: PayrollLocale;
  timeZone?: string;
  technicianTotals: PayrollTechnicianTotal[];
  grandTotal: PayrollTotals;
};

const MONEY_FORMAT = '"$"#,##0.00';

function setMoneyCell(cell: ExcelJS.Cell, value: number | null | undefined, blankIfUnset = false) {
  if (blankIfUnset && (value === null || value === undefined)) {
    cell.value = null;
    return;
  }
  cell.value = value ?? 0;
  cell.numFmt = MONEY_FORMAT;
}

export async function buildPayrollXlsx(rows: PayrollRow[], opts: PayrollXlsxOptions): Promise<Buffer> {
  const locale = opts.locale ?? 'en';
  const timeZone = opts.timeZone ?? 'America/Chicago';
  const labels = payrollCsvLabels(locale);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Cadenza';

  const sheetName = locale === 'es' ? 'Nómina' : 'Payroll';
  const totalsName = locale === 'es' ? 'Totales' : 'Totals';
  const sheet = wb.addWorksheet(sheetName);
  const totals = wb.addWorksheet(totalsName);

  sheet.addRow(labels.header);
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  for (const r of rows) {
    const row = sheet.addRow([
      neutralizeSpreadsheetText(r.technicianName),
      r.date,
      neutralizeSpreadsheetText(r.customer),
      neutralizeSpreadsheetText(r.address),
      formatCompletedTime(r.completedAt, timeZone),
      neutralizeSpreadsheetText(r.routeName),
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    setMoneyCell(row.getCell(7), r.customerPrice, true);
    setMoneyCell(row.getCell(8), r.technicianPay, true);
    setMoneyCell(row.getCell(9), r.extra_customer_price, true);
    setMoneyCell(row.getCell(10), r.extra_technician_pay, true);
    setMoneyCell(row.getCell(11), r.customerTotal, false);
    setMoneyCell(row.getCell(12), r.technicianTotal, false);
  }

  const colWidths = [22, 12, 22, 36, 18, 18, 14, 14, 16, 16, 14, 14];
  colWidths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = Math.min(w, 40);
  });

  totals.addRow(labels.summary);
  totals.getRow(1).font = { bold: true };
  totals.views = [{ state: 'frozen', ySplit: 1 }];

  for (const s of opts.technicianTotals) {
    const row = totals.addRow([
      neutralizeSpreadsheetText(s.fullName),
      s.completed,
      null,
      null,
      null,
      null,
      s.missingTechnicianPay,
    ]);
    setMoneyCell(row.getCell(3), s.technicianPay, false);
    setMoneyCell(row.getCell(4), s.extraTechnicianPay, false);
    setMoneyCell(row.getCell(5), s.technicianTotal, false);
    setMoneyCell(row.getCell(6), s.customerTotal, false);
  }

  const g = opts.grandTotal;
  const grand = totals.addRow([
    labels.grandTotal,
    g.completed,
    null,
    null,
    null,
    null,
    g.missingTechnicianPay,
  ]);
  grand.font = { bold: true };
  setMoneyCell(grand.getCell(3), g.technicianPay, false);
  setMoneyCell(grand.getCell(4), g.extraTechnicianPay, false);
  setMoneyCell(grand.getCell(5), g.technicianTotal, false);
  setMoneyCell(grand.getCell(6), g.customerTotal, false);

  [22, 14, 14, 18, 14, 14, 12].forEach((w, i) => {
    totals.getColumn(i + 1).width = w;
  });

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
