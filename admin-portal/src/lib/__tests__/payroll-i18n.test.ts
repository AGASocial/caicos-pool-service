import en from '../../../messages/en.json';
import es from '../../../messages/es.json';

const REQUIRED = [
  'payroll_title',
  'payroll_description',
  'payroll_openPayroll',
  'payroll_filtersTitle',
  'payroll_technician',
  'payroll_allTechnicians',
  'payroll_route',
  'payroll_allRoutes',
  'payroll_noRoute',
  'payroll_exportXlsx',
  'payroll_downloading',
  'payroll_card_completed',
  'payroll_card_technicianPay',
  'payroll_card_extras',
  'payroll_card_total',
  'payroll_card_missingPay',
  'payroll_totalsByTechnician',
  'payroll_jobsTitle',
  'payroll_col_jobs',
  'payroll_col_customerPrice',
  'payroll_col_technicianPay',
  'payroll_col_extraCustomerPrice',
  'payroll_col_extraTechnicianPay',
  'payroll_col_customerTotal',
  'payroll_col_technicianTotal',
  'payroll_payNotSet',
  'payroll_unset',
  'payroll_empty',
  'payroll_emptyHint',
  'payroll_extrasUnavailable',
  'payroll_error_range',
  'payroll_error_notFound',
  'payroll_error_load',
  'payroll_error_tooLarge',
  'payroll_error_download',
  'payroll_retry',
  'payroll_pageOf',
  'payrollExportCsv',
  'dateFrom',
  'dateTo',
  'applyFilters',
  'loading',
];

describe('payroll i18n parity (KAN-158)', () => {
  it('has every payroll_* key in en and es', () => {
    for (const key of REQUIRED) {
      expect(typeof (en as Record<string, unknown>)[key]).toBe('string');
      expect(typeof (es as Record<string, unknown>)[key]).toBe('string');
    }
  });
});
