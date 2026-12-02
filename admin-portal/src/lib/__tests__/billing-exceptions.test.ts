import enMessages from '../../../messages/en.json';
import esMessages from '../../../messages/es.json';
import {
  computeBillingExceptions,
  previousPeriodRange,
  type ComputeBillingExceptionsInput,
} from '@/lib/billing-exceptions';

function baseInput(overrides: Partial<ComputeBillingExceptionsInput> = {}): ComputeBillingExceptionsInput {
  return {
    dateFrom: '2026-10-05',
    dateTo: '2026-10-11',
    properties: [],
    jobs: [],
    routes: [],
    routeStops: [],
    routeStopSchedules: [],
    priceHistory: [],
    ...overrides,
  };
}

describe('previousPeriodRange', () => {
  it('computes previous 7-day range for Mon–Sun', () => {
    expect(previousPeriodRange('2026-10-05', '2026-10-11')).toEqual({
      from: '2026-09-28',
      to: '2026-10-04',
    });
  });

  it('computes previous 1-day range for single day', () => {
    expect(previousPeriodRange('2026-10-05', '2026-10-05')).toEqual({
      from: '2026-10-04',
      to: '2026-10-04',
    });
  });

  it('computes previous 14-day range for 14-day span', () => {
    expect(previousPeriodRange('2026-10-05', '2026-10-18')).toEqual({
      from: '2026-09-21',
      to: '2026-10-04',
    });
  });
});

describe('computeBillingExceptions — Rule 1 (unpriced_service)', () => {
  it('flags completed job with null customer_price as of scheduled_date', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p1',
            customer_name: 'QA Property A',
            address: '10 Oak St',
            city: 'QA City',
            state: 'TX',
            zip: '00000',
            is_active: true,
            customer_price: null,
            technician_pay: 40,
          },
        ],
        routes: [{ id: 'r1', name: 'QA Route 1', is_active: true, is_deleted: false }],
        jobs: [
          {
            id: 'j1',
            property_id: 'p1',
            route_id: 'r1',
            status: 'completed',
            is_deleted: false,
            scheduled_date: '2026-10-06',
          },
        ],
      }),
    );

    expect(res.counts.unpricedService).toBe(1);
    expect(res.unpricedService[0]).toEqual({
      jobId: 'j1',
      propertyId: 'p1',
      scheduledDate: '2026-10-06',
      customerName: 'QA Property A',
      address: '10 Oak St, QA City, TX 00000',
      routeId: 'r1',
      routeName: 'QA Route 1',
    });
  });

  it('excludes $0.00 customer_price (0 is a defined price, not null)', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p1',
            customer_name: 'QA Property Zero',
            address: '1 Zero St',
            is_active: true,
            customer_price: 0,
            technician_pay: 30,
          },
        ],
        jobs: [
          {
            id: 'j1',
            property_id: 'p1',
            route_id: null,
            status: 'completed',
            is_deleted: false,
            scheduled_date: '2026-10-06',
          },
        ],
      }),
    );

    expect(res.unpricedService).toHaveLength(0);
  });

  it('flags job when price was cleared in history on/before scheduled_date even if priced today', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p1',
            customer_name: 'QA Property Cleared',
            address: '2 Clear St',
            is_active: true,
            customer_price: 120,
            technician_pay: 40,
          },
        ],
        priceHistory: [
          {
            id: 'h1',
            property_id: 'p1',
            field: 'customer_price',
            old_value: 100,
            new_value: null,
            created_at: '2026-10-05T15:00:00Z',
          },
          {
            id: 'h2',
            property_id: 'p1',
            field: 'customer_price',
            old_value: null,
            new_value: 120,
            created_at: '2026-10-10T15:00:00Z',
          },
        ],
        jobs: [
          {
            id: 'j1',
            property_id: 'p1',
            route_id: null,
            status: 'completed',
            is_deleted: false,
            scheduled_date: '2026-10-06',
          },
        ],
      }),
    );

    expect(res.unpricedService.map((r) => r.jobId)).toEqual(['j1']);
  });

  it('excludes non-completed and soft-deleted jobs', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p1',
            customer_name: 'QA Property A',
            address: '10 Oak St',
            is_active: true,
            customer_price: null,
            technician_pay: null,
          },
        ],
        jobs: [
          {
            id: 'j-pending',
            property_id: 'p1',
            route_id: null,
            status: 'pending',
            is_deleted: false,
            scheduled_date: '2026-10-06',
          },
          {
            id: 'j-deleted',
            property_id: 'p1',
            route_id: null,
            status: 'completed',
            is_deleted: true,
            scheduled_date: '2026-10-06',
          },
        ],
      }),
    );

    expect(res.unpricedService).toHaveLength(0);
  });
});

describe('computeBillingExceptions — Rule 2 (priced_no_service)', () => {
  it('flags active priced property expected via weekly route stop with 0 completed jobs', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p1',
            customer_name: 'QA Property B',
            address: '20 Pine St',
            is_active: true,
            customer_price: 120,
            technician_pay: 40,
          },
        ],
        routes: [{ id: 'r1', name: 'QA Route 1', is_active: true, is_deleted: false }],
        routeStops: [
          {
            id: 's1',
            route_id: 'r1',
            property_id: 'p1',
            day_of_week: 2, // Tuesday 2026-10-06
            service_frequency: 'weekly',
            week_ordinal: null,
            is_deleted: false,
          },
        ],
      }),
    );

    expect(res.pricedNoService).toEqual([
      {
        propertyId: 'p1',
        customerName: 'QA Property B',
        address: '20 Pine St',
        customerPrice: 120,
        reason: 'route_stop',
        routeName: 'QA Route 1',
        jobId: null,
        jobStatus: null,
      },
    ]);
  });

  it('respects monthly week_ordinal and effective-dated route_stop_schedules', () => {
    // 2026-10-05..2026-10-11 contains 1st Tuesday (Oct 6) and 2nd Tuesday is Oct 13
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p-match',
            customer_name: 'QA Monthly Match',
            address: '1 St',
            is_active: true,
            customer_price: 90,
            technician_pay: 30,
          },
          {
            id: 'p-miss',
            customer_name: 'QA Monthly Miss',
            address: '2 St',
            is_active: true,
            customer_price: 90,
            technician_pay: 30,
          },
        ],
        routes: [{ id: 'r1', name: 'QA Route M', is_active: true, is_deleted: false }],
        routeStops: [
          {
            id: 's-match',
            route_id: 'r1',
            property_id: 'p-match',
            day_of_week: 5,
            service_frequency: 'monthly',
            week_ordinal: 4,
            is_deleted: false,
          },
          {
            id: 's-miss',
            route_id: 'r1',
            property_id: 'p-miss',
            day_of_week: 2,
            service_frequency: 'monthly',
            week_ordinal: 2,
            is_deleted: false,
          },
        ],
        routeStopSchedules: [
          {
            id: 'seg-1',
            route_stop_id: 's-match',
            effective_from: '2026-10-01',
            effective_until: null,
            day_of_week: 2, // 1st Tuesday Oct 6 -> matches!
            service_frequency: 'monthly',
            week_ordinal: 1,
            is_deleted: false,
          },
        ],
      }),
    );

    expect(res.pricedNoService.map((r) => r.propertyId)).toEqual(['p-match']);
  });

  it('includes skipped or cancelled scheduled job when no completed job exists', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p1',
            customer_name: 'QA Property C',
            address: '30 Elm St',
            is_active: true,
            customer_price: 95,
            technician_pay: 35,
          },
        ],
        jobs: [
          {
            id: 'j-skip',
            property_id: 'p1',
            route_id: null,
            status: 'skipped',
            is_deleted: false,
            scheduled_date: '2026-10-07',
          },
        ],
      }),
    );

    expect(res.pricedNoService).toEqual([
      {
        propertyId: 'p1',
        customerName: 'QA Property C',
        address: '30 Elm St',
        customerPrice: 95,
        reason: 'scheduled_job',
        routeName: null,
        jobId: 'j-skip',
        jobStatus: 'skipped',
      },
    ]);
  });

  it('excludes unscheduled priced properties and inactive properties', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p-adhoc',
            customer_name: 'QA AdHoc Priced',
            address: '40 Oak St',
            is_active: true,
            customer_price: 150,
            technician_pay: 50,
          },
          {
            id: 'p-inactive',
            customer_name: 'QA Inactive Priced',
            address: '50 Oak St',
            is_active: false,
            customer_price: 150,
            technician_pay: 50,
          },
        ],
        routes: [{ id: 'r1', name: 'QA Route 1', is_active: true, is_deleted: false }],
        routeStops: [
          {
            id: 's-inactive',
            route_id: 'r1',
            property_id: 'p-inactive',
            day_of_week: 2,
            service_frequency: 'weekly',
            week_ordinal: null,
            is_deleted: false,
          },
        ],
      }),
    );

    expect(res.pricedNoService).toHaveLength(0);
  });
});

describe('computeBillingExceptions — Rule 3 (inactive_serviced)', () => {
  it('flags completed not-deleted job on inactive property and ignores pending/deleted', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p-inact',
            customer_name: 'QA Property D',
            address: '40 Cedar St',
            is_active: false,
            customer_price: 110,
            technician_pay: 40,
          },
        ],
        jobs: [
          {
            id: 'j-comp',
            property_id: 'p-inact',
            route_id: null,
            status: 'completed',
            is_deleted: false,
            scheduled_date: '2026-10-07',
          },
          {
            id: 'j-pend',
            property_id: 'p-inact',
            route_id: null,
            status: 'pending',
            is_deleted: false,
            scheduled_date: '2026-10-08',
          },
          {
            id: 'j-del',
            property_id: 'p-inact',
            route_id: null,
            status: 'completed',
            is_deleted: true,
            scheduled_date: '2026-10-08',
          },
        ],
      }),
    );

    expect(res.inactiveServiced.map((r) => r.jobId)).toEqual(['j-comp']);
  });
});

describe('computeBillingExceptions — Rule 4 (wow_variance)', () => {
  it('flags visit delta >= 1, customer_price or technician_pay delta >= $0.01, and excludes unchanged', () => {
    const res = computeBillingExceptions(
      baseInput({
        properties: [
          {
            id: 'p-same',
            customer_name: 'QA Unchanged',
            address: '1 Same St',
            is_active: true,
            customer_price: 100,
            technician_pay: 40,
          },
          {
            id: 'p-visits',
            customer_name: 'QA Visit Change',
            address: '2 Visit St',
            is_active: true,
            customer_price: 100,
            technician_pay: 40,
          },
          {
            id: 'p-price',
            customer_name: 'QA Price Change',
            address: '3 Price St',
            is_active: true,
            customer_price: 100.01,
            technician_pay: 40,
          },
          {
            id: 'p-techpay',
            customer_name: 'QA Pay Cleared',
            address: '4 Pay St',
            is_active: true,
            customer_price: 100,
            technician_pay: null,
          },
        ],
        priceHistory: [
          {
            id: 'h-price',
            property_id: 'p-price',
            field: 'customer_price',
            old_value: 100,
            new_value: 100.01,
            created_at: '2026-10-06T12:00:00Z',
          },
          {
            id: 'h-pay',
            property_id: 'p-techpay',
            field: 'technician_pay',
            old_value: 40,
            new_value: null,
            created_at: '2026-10-06T12:00:00Z',
          },
        ],
        jobs: [
          // Unchanged: 1 prev, 1 cur
          { id: 'js1', property_id: 'p-same', route_id: null, status: 'completed', scheduled_date: '2026-09-29' },
          { id: 'js2', property_id: 'p-same', route_id: null, status: 'completed', scheduled_date: '2026-10-06' },
          // Visit change: 1 prev, 2 cur
          { id: 'jv1', property_id: 'p-visits', route_id: null, status: 'completed', scheduled_date: '2026-09-29' },
          { id: 'jv2', property_id: 'p-visits', route_id: null, status: 'completed', scheduled_date: '2026-10-06' },
          { id: 'jv3', property_id: 'p-visits', route_id: null, status: 'completed', scheduled_date: '2026-10-09' },
          // Price change: 1 prev, 1 cur
          { id: 'jp1', property_id: 'p-price', route_id: null, status: 'completed', scheduled_date: '2026-09-29' },
          { id: 'jp2', property_id: 'p-price', route_id: null, status: 'completed', scheduled_date: '2026-10-06' },
          // Tech pay cleared: 1 prev, 1 cur
          { id: 'jt1', property_id: 'p-techpay', route_id: null, status: 'completed', scheduled_date: '2026-09-29' },
          { id: 'jt2', property_id: 'p-techpay', route_id: null, status: 'completed', scheduled_date: '2026-10-06' },
        ],
      }),
    );

    expect(res.wowVariance.map((r) => r.propertyId)).toEqual(['p-techpay', 'p-price', 'p-visits']);
    const visitsRow = res.wowVariance.find((r) => r.propertyId === 'p-visits')!;
    expect(visitsRow.visitDelta).toBe(1);
    const priceRow = res.wowVariance.find((r) => r.propertyId === 'p-price')!;
    expect(priceRow.previousCustomerPrice).toBe(100);
    expect(priceRow.currentCustomerPrice).toBe(100.01);
    const payRow = res.wowVariance.find((r) => r.propertyId === 'p-techpay')!;
    expect(payRow.previousTechnicianPay).toBe(40);
    expect(payRow.currentTechnicianPay).toBeNull();
  });

  it('enforces companyId isolation at the pure-function level', () => {
    const res = computeBillingExceptions(
      baseInput({
        companyId: 'co-a',
        properties: [
          {
            id: 'p-a',
            company_id: 'co-a',
            customer_name: 'QA Tenant A',
            address: '1 A St',
            is_active: true,
            customer_price: null,
            technician_pay: 30,
          },
          {
            id: 'p-b',
            company_id: 'co-b',
            customer_name: 'QA Tenant B',
            address: '1 B St',
            is_active: true,
            customer_price: null,
            technician_pay: 30,
          },
        ],
        jobs: [
          { id: 'j-a', company_id: 'co-a', property_id: 'p-a', route_id: null, status: 'completed', scheduled_date: '2026-10-06' },
          { id: 'j-b', company_id: 'co-b', property_id: 'p-b', route_id: null, status: 'completed', scheduled_date: '2026-10-06' },
        ],
      }),
    );

    expect(res.unpricedService.map((r) => r.jobId)).toEqual(['j-a']);
  });
});

describe('i18n parity for billingExceptions_* keys (AC-12)', () => {
  it('has identical billingExceptions_* keys in en.json and es.json', () => {
    const enKeys = Object.keys(enMessages)
      .filter((k) => k.startsWith('billingExceptions_'))
      .sort();
    const esKeys = Object.keys(esMessages)
      .filter((k) => k.startsWith('billingExceptions_'))
      .sort();

    expect(enKeys.length).toBeGreaterThan(20);
    expect(esKeys).toEqual(enKeys);
  });
});
