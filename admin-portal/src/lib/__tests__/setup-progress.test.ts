/**
 * KAN-281 AC-6 / AC-7 / AC-8 — derive setup progress (no migration).
 */

import { buildSetupProgress } from '../setup-progress';

describe('buildSetupProgress (KAN-281)', () => {
  it('AC-6: empty company → nothing complete; card shown', () => {
    const p = buildSetupProgress({
      companyPhone: null,
      technicianCount: 0,
      propertyCount: 0,
      routeWithStopCount: 0,
    });
    expect(p.complete).toBe(false);
    expect(p.completedCount).toBe(0);
    expect(p.showDashboardCard).toBe(true);
    expect(p.firstIncomplete).toBe('company');
  });

  it('AC-6: phone set marks company done', () => {
    const p = buildSetupProgress({
      companyPhone: '555-0100',
      technicianCount: 0,
      propertyCount: 0,
      routeWithStopCount: 0,
    });
    expect(p.company).toBe(true);
    expect(p.completedCount).toBe(1);
    expect(p.showDashboardCard).toBe(true);
    expect(p.firstIncomplete).toBe('technicians');
  });

  it('AC-6: blank phone is not done', () => {
    expect(
      buildSetupProgress({
        companyPhone: '   ',
        technicianCount: 0,
        propertyCount: 0,
        routeWithStopCount: 0,
      }).company,
    ).toBe(false);
  });

  it('all steps complete → no card', () => {
    const p = buildSetupProgress({
      companyPhone: '555',
      technicianCount: 1,
      propertyCount: 1,
      routeWithStopCount: 1,
    });
    expect(p.complete).toBe(true);
    expect(p.completedCount).toBe(4);
    expect(p.showDashboardCard).toBe(false);
    expect(p.firstIncomplete).toBe(null);
  });

  it('AC-8 grandfather: existing property hides card even if phone missing', () => {
    const p = buildSetupProgress({
      companyPhone: null,
      technicianCount: 0,
      propertyCount: 2,
      routeWithStopCount: 0,
    });
    expect(p.showDashboardCard).toBe(false);
    expect(p.complete).toBe(false);
  });

  it('AC-8 grandfather: existing technician hides card', () => {
    const p = buildSetupProgress({
      companyPhone: null,
      technicianCount: 1,
      propertyCount: 0,
      routeWithStopCount: 0,
    });
    expect(p.showDashboardCard).toBe(false);
  });
});
