/**
 * @jest-environment node
 */
import ExcelJS from 'exceljs';
import { buildPayrollXlsx } from '../payroll-xlsx';
import { buildPayrollTotals, buildTechnicianTotals, mapPayrollRows } from '../payroll-export';

describe('payroll-xlsx', () => {
  const jobs = [
    {
      id: 'j1',
      scheduled_date: '2026-10-06',
      technician_id: 't1',
      property_id: 'p1',
      route_id: 'r1',
      extra_customer_price: null,
      extra_technician_pay: 10,
      technician: { full_name: 'QA Tech A' },
      route: { name: 'QA Route 1' },
      property: {
        customer_name: 'QA Property',
        address: '1 A St',
        city: 'QA City',
        state: 'TX',
        zip: '00000',
        customer_price: 45,
        technician_pay: null,
      },
      reports: [{ departure_time: '2026-10-06T15:00:00Z', is_deleted: false }],
    },
  ];

  it('builds a workbook with two sheets, numeric money, empty unset cells, es headers', async () => {
    const rows = mapPayrollRows(jobs);
    const technicianTotals = buildTechnicianTotals(rows);
    const grandTotal = buildPayrollTotals(rows);
    const buf = await buildPayrollXlsx(rows, {
      locale: 'es',
      technicianTotals,
      grandTotal,
    });

    const wb = new ExcelJS.Workbook();
    // exceljs typings accept Buffer-like
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);

    expect(wb.worksheets.map((s) => s.name)).toEqual(['Nómina', 'Totales']);
    const sheet = wb.getWorksheet('Nómina')!;
    expect(sheet.getRow(1).getCell(1).value).toBe('Técnico');
    expect(sheet.getRow(1).getCell(6).value).toBe('Ruta');
    const data = sheet.getRow(2);
    expect(data.getCell(1).value).toBe('QA Tech A');
    expect(data.getCell(7).value).toBe(45);
    expect(data.getCell(8).value).toBeNull(); // unset technician pay
    expect(data.getCell(10).value).toBe(10);
    expect(data.getCell(11).value).toBe(45);
    expect(data.getCell(12).value).toBe(10);

    const totals = wb.getWorksheet('Totales')!;
    expect(totals.getRow(1).getCell(2).value).toBe('Piscinas completadas');
    expect(totals.rowCount).toBeGreaterThanOrEqual(3); // header + tech + grand
  });

  it('neutralizes formula-like text cells', async () => {
    const rows = mapPayrollRows([
      {
        ...jobs[0],
        technician: { full_name: '=CMD' },
        route: { name: '+Route' },
        property: { ...jobs[0].property, customer_name: '@Cust' },
      },
    ]);
    const buf = await buildPayrollXlsx(rows, {
      technicianTotals: buildTechnicianTotals(rows),
      grandTotal: buildPayrollTotals(rows),
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    const sheet = wb.getWorksheet('Payroll')!;
    expect(String(sheet.getRow(2).getCell(1).value)).toBe("'=CMD");
    expect(String(sheet.getRow(2).getCell(3).value)).toBe("'@Cust");
    expect(String(sheet.getRow(2).getCell(6).value)).toBe("'+Route");
  });
});
