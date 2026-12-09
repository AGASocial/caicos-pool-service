/** Shared fixture for KAN-157 job extras tests (generic labels only, two companies). */
import type { FakeDb, Row } from './fake-supabase';

export const JX = {
  companyA: '00000000-0000-4000-8000-0000000000a1',
  companyB: '00000000-0000-4000-8000-0000000000b1',
  ownerA: '00000000-0000-4000-8000-00000000a010',
  adminA: '00000000-0000-4000-8000-00000000a011',
  opsA: '00000000-0000-4000-8000-00000000a012',
  techA: '00000000-0000-4000-8000-00000000a013',
  officeB: '00000000-0000-4000-8000-00000000b010',
  propA: '00000000-0000-4000-8000-0000000000c1',
  propB: '00000000-0000-4000-8000-0000000000c2',
  routeA: '00000000-0000-4000-8000-0000000000d1',
  /** pending job in company A assigned to techA, no extras, both flags off */
  jobPending: '00000000-0000-4000-8000-0000000000e1',
  /** completed job in company A assigned to techA, extras 20 / 12.5, has_paid_extras on, send off */
  jobCompleted: '00000000-0000-4000-8000-0000000000e2',
  /** job in company B */
  jobForeign: '00000000-0000-4000-8000-0000000000e3',
} as const;

export const ROLE_USERS = {
  owner: JX.ownerA,
  admin: JX.adminA,
  operations: JX.opsA,
  technician: JX.techA,
} as const;

const job = (id: string, company: string, property: string, extra: Row = {}): Row => ({
  id,
  company_id: company,
  property_id: property,
  technician_id: JX.techA,
  route_id: null,
  scheduled_date: '2026-11-30',
  scheduled_time: null,
  status: 'pending',
  notes: null,
  job_source: 'ad_hoc',
  visit_kind_id: null,
  has_paid_extras: false,
  send_paid_extra_report: false,
  extra_customer_price: null,
  extra_technician_pay: null,
  ...extra,
});

export function makeJobExtrasDb(): FakeDb {
  return {
    cadenza_profiles: [
      { id: JX.ownerA, company_id: JX.companyA, role: 'owner', full_name: 'Owner A' },
      { id: JX.adminA, company_id: JX.companyA, role: 'admin', full_name: 'Admin A' },
      { id: JX.opsA, company_id: JX.companyA, role: 'operations', full_name: 'Ops A' },
      { id: JX.techA, company_id: JX.companyA, role: 'technician', full_name: 'Tech A' },
      { id: JX.officeB, company_id: JX.companyB, role: 'admin', full_name: 'Office B' },
    ],
    cadenza_properties: [
      { id: JX.propA, company_id: JX.companyA, customer_name: 'Cust A', address: '1 A St' },
      { id: JX.propB, company_id: JX.companyB, customer_name: 'Cust B', address: '1 B St' },
    ],
    cadenza_routes: [{ id: JX.routeA, company_id: JX.companyA, technician_id: JX.techA, name: 'Route A' }],
    cadenza_route_stops: [],
    cadenza_visit_reasons: [],
    cadenza_service_reports: [],
    cadenza_service_jobs: [
      job(JX.jobPending, JX.companyA, JX.propA),
      job(JX.jobCompleted, JX.companyA, JX.propA, {
        status: 'completed',
        has_paid_extras: true,
        send_paid_extra_report: false,
        extra_customer_price: 20,
        extra_technician_pay: 12.5,
      }),
      job(JX.jobForeign, JX.companyB, JX.propB, {
        technician_id: null,
        extra_customer_price: 99,
        extra_technician_pay: 88,
      }),
    ],
  };
}
