import en from '../../../messages/en.json';
import es from '../../../messages/es.json';

type Messages = Record<string, unknown>;

const GLOSSARY: Array<[string, string, string]> = [
  ['dashboard', 'Today', 'Hoy'],
  ['jobsWithIssues', 'Issues', 'Incidencias'],
  ['openIssues_title', 'Issues', 'Incidencias'],
  ['openIssues_navLabel', 'Issues', 'Incidencias'],
  ['planAndSubscription', 'Plan & subscription', 'Plan y suscripción'],
  ['reports', 'Performance', 'Rendimiento'],
  ['reportDeliveries_title', 'Sent reports', 'Reportes enviados'],
  ['reportDeliveries_navLabel', 'Sent reports', 'Reportes enviados'],
  ['adHocDispatch', 'One-time job', 'Trabajo puntual'],
  ['navSection_operations', 'Operations', 'Operación'],
  ['navSection_clients', 'Clients', 'Clientes'],
  ['navSection_teamPayroll', 'Team & payroll', 'Equipo y nómina'],
  ['navSection_reports', 'Reports', 'Reportes'],
];

describe('KAN-212 glossary (en / es)', () => {
  it.each(GLOSSARY)('%s uses the approved labels', (key, enValue, esValue) => {
    expect((en as Messages)[key]).toBe(enValue);
    expect((es as Messages)[key]).toBe(esValue);
  });

  it('has titles for the four AlertDialog confirms in both locales', () => {
    for (const messages of [en as Messages, es as Messages]) {
      expect(messages.confirmCancelSubscriptionTitle).toEqual(expect.any(String));
      expect(messages.confirmDeleteRouteTitle).toEqual(expect.any(String));
      expect(messages.confirmDeletePaymentMethodTitle).toEqual(expect.any(String));
      expect((messages.settings as Messages).templateDeleteTitle).toEqual(expect.any(String));
    }
  });

  it('keeps invoice and billing-history copy untouched', () => {
    expect((en as Messages).billingHistory).toBe('Billing History');
    expect((es as Messages).billingHistory).toBe('Historial de Facturación');
  });
});
