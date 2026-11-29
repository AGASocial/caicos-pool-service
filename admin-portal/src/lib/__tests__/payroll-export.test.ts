import {
  buildPayrollCsv,
  csvEscape,
  formatCompletedTime,
  isValidDate,
  mapPayrollRows,
  payrollLocale,
  statsCompletedTotal,
  UTF8_BOM,
} from '../payroll-export';

describe('payroll-export', () => {
  const jobs = [
    {
      id: 'j2', scheduled_date: '2026-10-06', updated_at: '2026-10-06T20:00:00Z', technician_id: 't2',
      technician: { full_name: 'Zoe Ríos' },
      property: { customer_name: 'Pérez, Ana', address: '123 Main St', city: 'Davie', state: 'FL', zip: '33328' },
      reports: [{ departure_time: '2026-10-06T15:30:00Z', is_deleted: false }],
    },
    {
      id: 'j1', scheduled_date: '2026-10-05', technician_id: 't1',
      technician: [{ full_name: 'Al Smith' }],
      property: [{ customer_name: 'Bob', address: '9 Elm', city: null, state: null, zip: null }],
      reports: [],
      updated_at: '2026-10-05T18:00:00Z',
    },
    { id: 'j3', scheduled_date: '2026-10-05', technician_id: null, reports: [] },
  ];

  it('maps, drops unassigned, sorts by tech then date', () => {
    const rows = mapPayrollRows(jobs);
    expect(rows.map((r) => r.technicianName)).toEqual(['Al Smith', 'Zoe Ríos']);
    expect(rows[1].address).toBe('123 Main St, Davie, FL 33328');
    expect(rows[1].completedAt).toBe('2026-10-06T15:30:00Z');
    expect(rows[0].completedAt).toBe('2026-10-05T18:00:00Z');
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

  it('builds BOM CSV with CRLF and summary', () => {
    const csv = buildPayrollCsv(mapPayrollRows(jobs), [{ technicianId: 't1', fullName: 'Al Smith', completed: 1 }], {
      includeSummary: true,
    });
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(
      'Technician,Date,Customer,Address,Completed Time,Extra Customer Price,Extra Technician Pay',
    );
    expect(lines[2]).toContain('"Pérez, Ana"');
    expect(lines).toContain('Technician,Completed Pools');
    expect(lines).toContain('Al Smith,1');
  });

  it('data rows equal the stats completed count (no summary block by default)', () => {
    // Regression: 1,726 completed on screen vs 1,758 CSV lines = header + 1,726 rows + blank + summary header + 30 techs.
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
    const csv = buildPayrollCsv(mapPayrollRows(jobs), [{ technicianId: 't1', fullName: 'Al Smith', completed: 1 }], {
      locale: 'es',
      includeSummary: true,
    });
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(
      'Técnico,Fecha,Cliente,Dirección,Hora de finalización,Precio extra al cliente,Pago extra al técnico',
    );
    expect(lines).toContain('Técnico,Piscinas completadas');
    expect(payrollLocale('es-MX')).toBe('es');
    expect(payrollLocale(null)).toBe('en');
  });

  describe('KAN-157 priced extras', () => {
    const withExtras = [
      {
        id: 'e1', scheduled_date: '2026-10-05', updated_at: '2026-10-05T18:00:00Z', technician_id: 't1',
        technician: { full_name: 'Al Smith' },
        property: { customer_name: 'Bob', address: '9 Elm' },
        reports: [],
        extra_customer_price: 20,
        extra_technician_pay: '12.5', // PostgREST may return NUMERIC as a string
      },
      {
        id: 'e2', scheduled_date: '2026-10-05', updated_at: '2026-10-05T19:00:00Z', technician_id: 't1',
        technician: { full_name: 'Al Smith' },
        property: { customer_name: 'Cy', address: '1 Oak' },
        reports: [],
        extra_customer_price: 0,
        extra_technician_pay: null,
      },
      {
        id: 'e3', scheduled_date: '2026-10-05', updated_at: '2026-10-05T20:00:00Z', technician_id: 't1',
        technician: { full_name: 'Al Smith' },
        property: { customer_name: 'Di', address: '2 Pine' },
        reports: [],
      },
    ];

    it('maps both amounts from the job columns; unset is null, zero stays 0', () => {
      const rows = mapPayrollRows(withExtras);
      expect(rows.map((r) => [r.extra_customer_price, r.extra_technician_pay])).toEqual([
        [20, 12.5],
        [0, null],
        [null, null],
      ]);
    });

    it('does not read property rates (ADR-003)', () => {
      const rows = mapPayrollRows([
        {
          ...withExtras[2],
          property: { customer_name: 'Di', address: '2 Pine', customer_price: 99, technician_pay: 77 } as never,
        },
      ]);
      expect(rows[0].extra_customer_price).toBeNull();
      expect(rows[0].extra_technician_pay).toBeNull();
    });

    it('appends the two CSV columns after the existing ones; null is an empty cell', () => {
      const csv = buildPayrollCsv(mapPayrollRows(withExtras), []);
      const lines = csv.slice(1).split('\r\n').filter(Boolean);
      expect(lines[0].split(',').slice(0, 5)).toEqual([
        'Technician', 'Date', 'Customer', 'Address', 'Completed Time',
      ]);
      expect(lines[1]).toMatch(/^Al Smith,2026-10-05,Bob,9 Elm,2026-10-05 13:00,20\.00,12\.50$/);
      expect(lines[2]).toMatch(/,0\.00,$/);
      expect(lines[3]).toMatch(/,,$/);
      for (const line of lines) expect(line.split(',')).toHaveLength(7);
    });

    it('localizes the new CSV headers for es', () => {
      const csv = buildPayrollCsv(mapPayrollRows(withExtras), [], { locale: 'es' });
      expect(csv.slice(1).split('\r\n')[0].split(',').slice(5)).toEqual([
        'Precio extra al cliente',
        'Pago extra al técnico',
      ]);
    });
  });

  it('validates dates', () => {
    expect(isValidDate('2026-10-01')).toBe(true);
    expect(isValidDate('2026-1-01')).toBe(false);
    expect(isValidDate(null)).toBe(false);
  });
});
