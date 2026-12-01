import {
  buildPayrollCsv,
  buildPayrollTotals,
  buildTechnicianTotals,
  csvEscape,
  formatCompletedTime,
  formatMoneyCell,
  formatMoneyTotal,
  indexPriceHistory,
  isValidDate,
  mapPayrollRows,
  payrollLocale,
  statsCompletedTotal,
  UTF8_BOM,
} from '../payroll-export';

describe('payroll-export', () => {
  const jobs = [
    {
      id: 'j2',
      scheduled_date: '2026-10-06',
      updated_at: '2026-10-06T20:00:00Z',
      technician_id: 't2',
      property_id: 'p2',
      route_id: 'r1',
      extra_customer_price: 5,
      extra_technician_pay: 2.5,
      technician: { full_name: 'Zoe Ríos' },
      route: { name: '=EvilRoute' },
      property: {
        customer_name: 'Pérez, Ana',
        address: '123 Main St',
        city: 'Davie',
        state: 'FL',
        zip: '33328',
        customer_price: 45,
        technician_pay: 30,
      },
      reports: [{ departure_time: '2026-10-06T15:30:00Z', is_deleted: false }],
    },
    {
      id: 'j1',
      scheduled_date: '2026-10-05',
      technician_id: 't1',
      property_id: 'p1',
      route_id: null,
      technician: [{ full_name: 'Al Smith' }],
      property: [
        {
          customer_name: 'Bob',
          address: '9 Elm',
          city: null,
          state: null,
          zip: null,
          customer_price: null,
          technician_pay: null,
        },
      ],
      reports: [],
      updated_at: '2026-10-05T18:00:00Z',
    },
    { id: 'j3', scheduled_date: '2026-10-05', technician_id: null, reports: [] },
  ];

  it('maps, drops unassigned, sorts by tech then date, includes money + route', () => {
    const rows = mapPayrollRows(jobs);
    expect(rows.map((r) => r.technicianName)).toEqual(['Al Smith', 'Zoe Ríos']);
    expect(rows[1].address).toBe('123 Main St, Davie, FL 33328');
    expect(rows[1].completedAt).toBe('2026-10-06T15:30:00Z');
    expect(rows[0].completedAt).toBe('2026-10-05T18:00:00Z');
    expect(rows[0].technicianPay).toBeNull();
    expect(rows[0].customerTotal).toBe(0);
    expect(rows[0].technicianTotal).toBe(0);
    expect(rows[0].routeName).toBe('');
    expect(rows[1].routeName).toBe('=EvilRoute');
    expect(rows[1].extra_customer_price).toBe(5);
    expect(rows[1].extra_technician_pay).toBe(2.5);
    expect(rows[1].customerTotal).toBe(50);
    expect(rows[1].technicianTotal).toBe(32.5);
    expect(rows[0].jobId).toBe('j1');
    expect(rows[0].propertyId).toBe('p1');
  });

  it('resolves rates from history as of scheduled_date', () => {
    const history = indexPriceHistory([
      {
        id: 'h1',
        property_id: 'p2',
        field: 'technician_pay',
        old_value: 20,
        new_value: 30,
        created_at: '2026-10-01T12:00:00Z',
      },
      {
        id: 'h2',
        property_id: 'p2',
        field: 'technician_pay',
        old_value: 30,
        new_value: 99,
        created_at: '2026-10-07T12:00:00Z',
      },
    ]);
    const rows = mapPayrollRows(jobs, history);
    const zoe = rows.find((r) => r.jobId === 'j2')!;
    // Job on 2026-10-06: change on 10-07 must not reprice; value stays 30 from prior history.
    expect(zoe.technicianPay).toBe(30);
    expect(zoe.ratesFrom).toBe('history');
  });

  it('formats completed time in zone', () => {
    expect(formatCompletedTime('2026-10-06T15:30:00Z', 'America/Chicago')).toBe('2026-10-06 10:30');
    expect(formatCompletedTime(null)).toBe('');
  });

  it('escapes CSV and neutralizes formulas', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('=SUM(A1)')).toBe("'=SUM(A1)");
  });

  it('builds BOM CSV with new columns, blanks vs 0.00, and no UUIDs', () => {
    const rows = mapPayrollRows(jobs);
    const csv = buildPayrollCsv(rows, [], { includeSummary: true });
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0].startsWith('Technician,Date,Customer,Address,Completed Time,Route,')).toBe(true);
    expect(lines[0]).toContain('Customer Total,Technician Total');
    expect(lines[0]).not.toMatch(/uuid|technician_id|job_id/i);
    expect(csv).not.toContain('j1');
    expect(csv).not.toContain('t1');
    expect(lines[1]).toContain('Al Smith,2026-10-05,Bob,9 Elm,');
    // Unset source cells blank; totals 0.00 (route + 4 money sources empty)
    expect(lines[1]).toMatch(/,,,,,0\.00,0\.00$/);
    expect(lines[2]).toContain("'=EvilRoute");
    expect(lines[2]).toContain(',45.00,30.00,5.00,2.50,50.00,32.50');
    expect(lines.some((l) => l.startsWith('Technician,Completed Pools,'))).toBe(true);
  });

  it('data rows equal the stats completed count (no summary block by default)', () => {
    const summary = [
      { technicianId: 't1', fullName: 'Al Smith', completed: 1 },
      { technicianId: 't2', fullName: 'Zoe Ríos', completed: 1 },
    ];
    const rows = mapPayrollRows(jobs);
    const lines = buildPayrollCsv(rows, summary).slice(1).split('\r\n').filter(Boolean);
    expect(lines.length - 1).toBe(statsCompletedTotal(summary));
    expect(lines.length - 1).toBe(rows.length);
  });

  it('localizes headers', () => {
    const csv = buildPayrollCsv(mapPayrollRows(jobs), [], {
      locale: 'es',
      includeSummary: true,
    });
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0].startsWith('Técnico,Fecha,Cliente,Dirección,Hora de finalización,Ruta,')).toBe(true);
    expect(lines.some((l) => l.startsWith('Técnico,Piscinas completadas,'))).toBe(true);
    expect(payrollLocale('es-MX')).toBe('es');
    expect(payrollLocale(null)).toBe('en');
  });

  it('sums totals in integer cents without float drift', () => {
    const rows = mapPayrollRows([
      {
        id: 'a',
        scheduled_date: '2026-10-05',
        technician_id: 't',
        technician: { full_name: 'T' },
        property: { customer_name: 'C', technician_pay: 0.1 },
        reports: [],
      },
      {
        id: 'b',
        scheduled_date: '2026-10-05',
        technician_id: 't',
        technician: { full_name: 'T' },
        property: { customer_name: 'C', technician_pay: 0.1 },
        reports: [],
      },
      {
        id: 'c',
        scheduled_date: '2026-10-05',
        technician_id: 't',
        technician: { full_name: 'T' },
        property: { customer_name: 'C', technician_pay: 0.1 },
        reports: [],
      },
    ]);
    const totals = buildPayrollTotals(rows);
    expect(totals.technicianPay).toBe(0.3);
    expect(formatMoneyTotal(totals.technicianPay)).toBe('0.30');
    const tech = buildTechnicianTotals(rows);
    expect(tech[0].missingTechnicianPay).toBe(0);
    expect(tech[0].completed).toBe(3);
  });

  it('counts unset technician pay as missing', () => {
    const rows = mapPayrollRows(jobs);
    const totals = buildPayrollTotals(rows);
    expect(totals.missingTechnicianPay).toBe(1);
    expect(formatMoneyCell(null)).toBe('');
    expect(formatMoneyCell(0)).toBe('0.00');
  });

  it('validates dates', () => {
    expect(isValidDate('2026-10-01')).toBe(true);
    expect(isValidDate('2026-1-01')).toBe(false);
    expect(isValidDate(null)).toBe(false);
  });
});
