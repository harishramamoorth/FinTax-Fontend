import { sampleFields, type DemoCategory, type DemoDocument, type DemoFields } from './demoWorkflow';
import { DEMO_CLIENTS, type DemoClientAccount } from './demoAccounts';
import { folderPathForCategory, periodIdFor } from './storage/periods';
import { readDemoSession } from './demoAuth';
import safeStorage from '@/lib/safeStorage';

export interface DemoTask {
  id: string;
  title: string;
  dueDate: string;
  owner: string;
  complete: boolean;
}

export interface ClientDemoProfile extends DemoClientAccount {
  registrationNumber: string;
  industry: string;
  period: string;
  payroll: { month: string; employees: number; gross: number; deductions: number; net: number };
  missingDocuments: string[];
  tasks: DemoTask[];
}

const profiles: ClientDemoProfile[] = [
  {
    ...DEMO_CLIENTS[0],
    registrationNumber: 'HRB 104822 · fictional',
    industry: 'Office supplies and consulting',
    period: 'October 2026',
    payroll: { month: 'September 2026', employees: 2, gross: 8500, deductions: 1700, net: 6800 },
    missingDocuments: ['October petty-cash receipts'],
    tasks: [
      { id: 'muster-bank', title: 'Confirm two October bank transactions', dueDate: '2026-10-25', owner: 'Lena M.', complete: false },
      { id: 'muster-payroll', title: 'Confirm September payroll totals', dueDate: '2026-10-27', owner: 'Jonas K.', complete: false },
      { id: 'muster-tax', title: 'Review VAT prepayment notice', dueDate: '2026-10-28', owner: 'Lena M.', complete: false },
    ],
  },
  {
    ...DEMO_CLIENTS[1],
    registrationNumber: 'HRB 220418 · fictional',
    industry: 'Outdoor goods wholesaler',
    period: 'October 2026',
    payroll: { month: 'September 2026', employees: 4, gross: 14200, deductions: 2980, net: 11220 },
    missingDocuments: ['September business bank statement', 'Two supplier receipts for October'],
    tasks: [
      { id: 'nord-inventory', title: 'Confirm inventory adjustment', dueDate: '2026-10-26', owner: 'Lena M.', complete: false },
      { id: 'nord-payroll', title: 'Send September payroll approval', dueDate: '2026-10-27', owner: 'Jonas K.', complete: false },
    ],
  },
  {
    ...DEMO_CLIENTS[2],
    registrationNumber: 'CN-778104 · fictional',
    industry: 'Import and distribution',
    period: 'October 2026',
    payroll: { month: 'September 2026', employees: 3, gross: 36500, deductions: 4200, net: 32300 },
    missingDocuments: ['October customs duty statement'],
    tasks: [
      { id: 'palm-customs', title: 'Upload October customs duty statement', dueDate: '2026-10-26', owner: 'Lena M.', complete: false },
      { id: 'palm-payroll', title: 'Confirm September payroll register', dueDate: '2026-10-29', owner: 'Jonas K.', complete: false },
    ],
  },
];

function documentRecord(
  client: ClientDemoProfile,
  id: string,
  name: string,
  category: DemoCategory,
  status: DemoDocument['status'],
  fields: Partial<DemoFields>,
  details: Record<string, string> = {},
  paymentStatus?: DemoDocument['paymentStatus'],
): DemoDocument {
  const documentDate = fields.documentDate ?? '2026-10-20';
  const year = Number(documentDate.slice(0, 4)) || 2026;
  const month = Number(documentDate.slice(5, 7)) || 10;
  return {
    id,
    name,
    category,
    periodId: periodIdFor(client.email, year, month),
    folder: folderPathForCategory(category, year, month),
    mime: name.toLowerCase().endsWith('.jpg') || name.toLowerCase().endsWith('.jpeg') ? 'image/jpeg' : 'application/pdf',
    sizeBytes: 190_000,
    createdAt: '2026-10-20T10:00:00.000Z',
    status,
    confidence: status === 'approved' ? 0.94 : 0.7,
    fields: { ...sampleFields(category, id), ...fields },
    sample: true,
    clientId: client.email,
    paymentStatus,
    currency: client.currency,
    extractedDetails: details,
    workflowStage: status === 'approved' ? 'completed' : 'staff_review',
    detectedLanguage: client.country === 'United Arab Emirates' ? 'English (fictional sample)' : 'German (fictional sample)',
    validationWarnings: status === 'approved' ? [] : ['Fictional example requires staff review.'],
    reviewHistory: [{ at: '2026-10-20T10:00:00.000Z', action: 'Demo sample added', details: 'Fictional client walkthrough data.' }],
    note: 'Fictional sample record for the interactive client assistant demo.',
  };
}

export const CLIENT_DEMO_PROFILES: ClientDemoProfile[] = profiles;

export const CLIENT_DEMO_DOCUMENTS: DemoDocument[] = [
  // ─── April 2026 (Approved, 4 files) ───
  documentRecord(profiles[0], 'MUS-INV-0426', 'April-consulting-revenue.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-04-18', counterparty: 'Rheinland Bürobedarf KG', reference: 'RE-2026-412',
    netAmount: '4033.61', vatRate: '19', vatAmount: '766.39', grossAmount: '4800.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-PUR-0426', 'April-office-hardware.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-04-10', counterparty: 'TechStore Köln GmbH', reference: 'TS-4091',
    netAmount: '1050.42', vatRate: '19', vatAmount: '199.58', grossAmount: '1250.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-BANK-0426', 'April-bank-statement.pdf', 'bank_statement', 'approved', {
    documentDate: '2026-04-30', counterparty: 'Rheinland Bank AG', reference: 'BK-0426',
  }),
  documentRecord(profiles[0], 'MUS-PAY-0426', 'April-payroll-summary.pdf', 'payroll', 'approved', {
    documentDate: '2026-04-30', counterparty: '2 employees', reference: 'PAY-0426',
  }, { 'Pay period': 'April 2026', 'Gross payroll': '8500.00 EUR', 'Net payroll': '6800.00 EUR' }),

  // ─── May 2026 (Approved, 5 files) ───
  documentRecord(profiles[0], 'MUS-INV-0526', 'May-consulting-service.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-05-14', counterparty: 'Elbe Projekt GmbH', reference: 'RE-2026-518',
    netAmount: '4370.00', vatRate: '19', vatAmount: '830.30', grossAmount: '5200.30',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-PUR-0526', 'May-software-licenses.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-05-09', counterparty: 'CloudWerk GmbH', reference: 'CW-509',
    netAmount: '747.90', vatRate: '19', vatAmount: '142.10', grossAmount: '890.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-BANK-0526', 'May-bank-statement.pdf', 'bank_statement', 'approved', {
    documentDate: '2026-05-31', counterparty: 'Rheinland Bank AG', reference: 'BK-0526',
  }),
  documentRecord(profiles[0], 'MUS-REC-0526', 'May-travel-receipts.pdf', 'receipt', 'approved', {
    documentDate: '2026-05-22', counterparty: 'Deutsche Bahn AG', reference: 'DB-522',
    netAmount: '286.13', vatRate: '19', vatAmount: '54.37', grossAmount: '340.50',
  }),
  documentRecord(profiles[0], 'MUS-PAY-0526', 'May-payroll-summary.pdf', 'payroll', 'approved', {
    documentDate: '2026-05-31', counterparty: '2 employees', reference: 'PAY-0526',
  }, { 'Pay period': 'May 2026', 'Gross payroll': '8500.00 EUR', 'Net payroll': '6800.00 EUR' }),

  // ─── June 2026 (Approved, 6 files) ───
  documentRecord(profiles[0], 'MUS-INV-0626', 'June-project-invoicing.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-06-15', counterparty: 'Westfalen Consulting KG', reference: 'RE-2026-620',
    netAmount: '5378.15', vatRate: '19', vatAmount: '1021.85', grossAmount: '6400.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-PUR-0626', 'June-cloud-hosting.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-06-11', counterparty: 'CloudWerk GmbH', reference: 'CW-611',
    netAmount: '436.97', vatRate: '19', vatAmount: '83.03', grossAmount: '520.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-BANK-0626', 'June-bank-statement.pdf', 'bank_statement', 'approved', {
    documentDate: '2026-06-30', counterparty: 'Rheinland Bank AG', reference: 'BK-0626',
  }),
  documentRecord(profiles[0], 'MUS-REC-0626', 'June-client-dinner.pdf', 'receipt', 'approved', {
    documentDate: '2026-06-20', counterparty: 'Restaurant Rheinblick', reference: 'REC-620',
    netAmount: '176.47', vatRate: '19', vatAmount: '33.53', grossAmount: '210.00',
  }),
  documentRecord(profiles[0], 'MUS-PAY-0626', 'June-payroll-summary.pdf', 'payroll', 'approved', {
    documentDate: '2026-06-30', counterparty: '2 employees', reference: 'PAY-0626',
  }, { 'Pay period': 'June 2026', 'Gross payroll': '8500.00 EUR', 'Net payroll': '6800.00 EUR' }),
  documentRecord(profiles[0], 'MUS-TAX-0626', 'June-advance-vat-submission.pdf', 'correspondence', 'approved', {
    documentDate: '2026-06-25', counterparty: 'Finanzamt Köln', reference: 'FA-USt-Q2',
  }),

  // ─── July 2026 (Approved, 4 files) ───
  documentRecord(profiles[0], 'MUS-INV-0726', 'July-strategy-workshop.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-07-16', counterparty: 'Hessen Media GmbH', reference: 'RE-2026-714',
    netAmount: '3445.38', vatRate: '19', vatAmount: '654.62', grossAmount: '4100.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-PUR-0726', 'July-telecom-expenses.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-07-08', counterparty: 'Telekom Deutschland GmbH', reference: 'TEL-708',
    netAmount: '319.33', vatRate: '19', vatAmount: '60.67', grossAmount: '380.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-BANK-0726', 'July-bank-statement.pdf', 'bank_statement', 'approved', {
    documentDate: '2026-07-31', counterparty: 'Rheinland Bank AG', reference: 'BK-0726',
  }),
  documentRecord(profiles[0], 'MUS-PAY-0726', 'July-payroll-summary.pdf', 'payroll', 'approved', {
    documentDate: '2026-07-31', counterparty: '2 employees', reference: 'PAY-0726',
  }, { 'Pay period': 'July 2026', 'Gross payroll': '8500.00 EUR', 'Net payroll': '6800.00 EUR' }),

  // ─── August 2026 (Approved, 7 files) ───
  documentRecord(profiles[0], 'MUS-INV-0826', 'August-retainer-fee.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-08-12', counterparty: 'Rheinland Bürobedarf KG', reference: 'RE-2026-802',
    netAmount: '4873.95', vatRate: '19', vatAmount: '926.05', grossAmount: '5800.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-INV-0827', 'August-additional-services.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-08-28', counterparty: 'Elbe Projekt GmbH', reference: 'RE-2026-828',
    netAmount: '1176.47', vatRate: '19', vatAmount: '223.53', grossAmount: '1400.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-PUR-0826', 'August-subcontractor.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-08-19', counterparty: 'IT-Spezialist Meyer', reference: 'SUB-819',
    netAmount: '1638.66', vatRate: '19', vatAmount: '311.34', grossAmount: '1950.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-BANK-0826', 'August-bank-statement.pdf', 'bank_statement', 'approved', {
    documentDate: '2026-08-31', counterparty: 'Rheinland Bank AG', reference: 'BK-0826',
  }),
  documentRecord(profiles[0], 'MUS-REC-0826', 'August-fuel-receipts.pdf', 'receipt', 'approved', {
    documentDate: '2026-08-24', counterparty: 'Aral Tankstelle Köln', reference: 'AR-824',
    netAmount: '155.46', vatRate: '19', vatAmount: '29.54', grossAmount: '185.00',
  }),
  documentRecord(profiles[0], 'MUS-PAY-0826', 'August-payroll-summary.pdf', 'payroll', 'approved', {
    documentDate: '2026-08-31', counterparty: '2 employees', reference: 'PAY-0826',
  }, { 'Pay period': 'August 2026', 'Gross payroll': '8500.00 EUR', 'Net payroll': '6800.00 EUR' }),
  documentRecord(profiles[0], 'MUS-TAX-0826', 'August-vat-return.pdf', 'correspondence', 'approved', {
    documentDate: '2026-08-15', counterparty: 'Finanzamt Köln', reference: 'FA-USt-08',
  }),

  // ─── September 2026 (CSV Available / Approved, 8 files) ───
  documentRecord(profiles[0], 'MUS-INV-0926', 'September-consulting-fee.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-09-15', counterparty: 'Hessen Media GmbH', reference: 'RE-2026-915',
    netAmount: '6050.42', vatRate: '19', vatAmount: '1149.58', grossAmount: '7200.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-PUR-0926', 'September-rent-utilities.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-09-02', counterparty: 'Immobilien Köln Nord', reference: 'MIETE-09',
    netAmount: '1764.71', vatRate: '19', vatAmount: '335.29', grossAmount: '2100.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-PUR-0927', 'September-marketing-campaign.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-09-12', counterparty: 'Online Marketing Werk GmbH', reference: 'OM-912',
    netAmount: '1260.50', vatRate: '19', vatAmount: '239.50', grossAmount: '1500.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-BANK-0926', 'September-bank-statement.pdf', 'bank_statement', 'approved', {
    documentDate: '2026-09-30', counterparty: 'Rheinland Bank AG', reference: 'BK-0926',
  }),
  documentRecord(profiles[0], 'MUS-REC-0926', 'September-supplies-receipt.pdf', 'receipt', 'approved', {
    documentDate: '2026-09-18', counterparty: 'Staples Bürobedarf', reference: 'ST-918',
    netAmount: '243.70', vatRate: '19', vatAmount: '46.30', grossAmount: '290.00',
  }),
  documentRecord(profiles[0], 'MUS-PAY-0926', 'September-payroll-summary.pdf', 'payroll', 'approved', {
    documentDate: '2026-09-30', counterparty: '2 employees', reference: 'PAY-0926',
  }, { 'Pay period': 'September 2026', 'Gross payroll': '8500.00 EUR', 'Deductions': '1700.00 EUR', 'Net payroll': '6800.00 EUR' }),
  documentRecord(profiles[0], 'MUS-COR-0926', 'September-client-confirmation.pdf', 'correspondence', 'approved', {
    documentDate: '2026-09-22', counterparty: 'FinTax Beratung', reference: 'CONF-0926',
  }),
  documentRecord(profiles[0], 'MUS-TAX-0926', 'September-tax-notice.pdf', 'correspondence', 'approved', {
    documentDate: '2026-09-25', counterparty: 'Finanzamt Köln', reference: 'FA-K-0926',
  }),

  // ─── October 2026 (Action Required / Review, 5 files) ───
  documentRecord(profiles[0], 'MUS-INV-1026', 'October-sales-invoice-1026.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-10-08', counterparty: 'Rheinland Bürobedarf KG', reference: 'MUS-INV-1026',
    netAmount: '2500.00', vatRate: '19', vatAmount: '475.00', grossAmount: '2975.00',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-INV-1031', 'Consulting-invoice-1031.pdf', 'sales_invoice', 'review', {
    documentDate: '2026-10-15', counterparty: 'Elbe Projekt GmbH', reference: 'MUS-INV-1031',
    netAmount: '600.00', vatRate: '19', vatAmount: '114.00', grossAmount: '714.00',
  }, {}, 'unpaid'),
  documentRecord(profiles[0], 'MUS-PUR-441', 'Cloud-services-invoice-441.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-10-12', counterparty: 'CloudWerk GmbH', reference: 'CW-441',
    netAmount: '450.00', vatRate: '19', vatAmount: '85.50', grossAmount: '535.50',
  }, {}, 'paid'),
  documentRecord(profiles[0], 'MUS-BANK-1026', 'Muster-bank-statement-October.pdf', 'bank_statement', 'review', {
    documentDate: '2026-10-20', counterparty: 'Rheinland Bank AG', reference: 'MUS-BANK-1026',
  }, {
    'Opening balance': '5200.00 EUR',
    'Closing balance': '6440.00 EUR',
    'Transaction 1': '2026-10-08 · Rheinland Bürobedarf KG · Credit: 2975.00 EUR',
    'Transaction 2': '2026-10-12 · CloudWerk GmbH · Debit: 535.50 EUR',
    'Transaction 3': '2026-10-18 · Elbe Projekt GmbH · Credit: 714.00 EUR',
  }),
  documentRecord(profiles[0], 'MUS-FA-1026', 'Finanzamt-VAT-notice-October.pdf', 'correspondence', 'action_required', {
    documentDate: '2026-10-16', counterparty: 'Finanzamt Köln', reference: 'FA-K-2026-881',
    description: 'VAT prepayment of EUR 1,420 due 10 November 2026.',
  }, { 'Letter summary': 'VAT prepayment notice for EUR 1,420.00; payment due 2026-11-10.' }),

  documentRecord(profiles[1], 'NOR-SALES-811', 'Nordlicht-order-811.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-10-10', counterparty: 'Alpen Outdoor GmbH', reference: 'NOR-SALES-811',
    netAmount: '1800.00', vatRate: '19', vatAmount: '342.00', grossAmount: '2142.00',
  }, {}, 'unpaid'),
  documentRecord(profiles[1], 'NOR-PUR-337', 'Nordlicht-supplier-337.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-10-13', counterparty: 'Bergsport Import KG', reference: 'NOR-PUR-337',
    netAmount: '920.00', vatRate: '19', vatAmount: '174.80', grossAmount: '1094.80',
  }, {}, 'paid'),
  documentRecord(profiles[1], 'NOR-PAY-0926', 'Nordlicht-payroll-September.pdf', 'payroll', 'approved', {
    documentDate: '2026-09-30', counterparty: '4 employees', reference: 'NOR-PAY-0926',
  }, { 'Pay period': 'September 2026', 'Gross payroll': '14200.00 EUR', 'Deductions': '2980.00 EUR', 'Net payroll': '11220.00 EUR' }),
  documentRecord(profiles[1], 'NOR-FA-110', 'Nordlicht-tax-office-letter.pdf', 'correspondence', 'needs_information', {
    documentDate: '2026-10-14', counterparty: 'Finanzamt Hamburg', reference: 'FA-HH-2026-110',
    description: 'Clarification requested for an input VAT entry. Reply due 2026-11-09.',
  }, { 'Letter summary': 'Finanzamt requests supporting evidence for an input VAT entry by 2026-11-09.' }),
  documentRecord(profiles[1], 'NOR-PUR-337-COPY', 'Nordlicht-supplier-337-copy.pdf', 'purchase_invoice', 'review', {
    documentDate: '2026-10-13', counterparty: 'Bergsport Import KG', reference: 'NOR-PUR-337',
    netAmount: '920.00', vatRate: '19', vatAmount: '174.80', grossAmount: '1094.80',
  }),
  documentRecord(profiles[1], 'NOR-PUR-338', 'Nordlicht-supplier-338.pdf', 'purchase_invoice', 'review', {
    documentDate: '2026-10-18', counterparty: 'Hanseatic Wholesale GmbH', reference: 'NOR-PUR-338',
    netAmount: '1000.00', vatRate: '19', vatAmount: '190.00', grossAmount: '1180.00',
  }),
  {
    ...documentRecord(profiles[1], 'NOR-PUR-SEP-044', 'Nordlicht-invoice-wrong-month.pdf', 'purchase_invoice', 'review', {
      documentDate: '2026-09-30', counterparty: 'Elbe Logistics GmbH', reference: 'EL-044',
      netAmount: '300.00', vatRate: '19', vatAmount: '57.00', grossAmount: '357.00',
    }),
    periodId: periodIdFor(profiles[1].email, 2026, 10),
    folder: folderPathForCategory('purchase_invoice', 2026, 10),
  },
  {
    ...documentRecord(profiles[1], 'NOR-REC-BLUR', 'Nordlicht-blurry-receipt.jpg', 'receipt', 'review', {
      documentDate: '2026-10-19', counterparty: 'Muster Markt', reference: 'REC-019',
      netAmount: '80.00', vatRate: '19', vatAmount: '15.20', grossAmount: '95.20',
    }),
    confidence: 0.28,
    validationWarnings: ['Fictional low-quality photo sample; confirm all fields against a clearer original.'],
    note: 'Low-confidence sample image for review.',
  },
  documentRecord(profiles[1], 'NOR-BANK-0926', 'Nordlicht-bank-statement-September.pdf', 'bank_statement', 'approved', {
    documentDate: '2026-09-30', counterparty: 'Nordlicht Demo Bank', reference: 'NOR-BANK-0926',
  }, { 'Opening balance': '9000.00 EUR', 'Closing balance': '10000.00 EUR' }),
  documentRecord(profiles[1], 'NOR-BANK-1026', 'Nordlicht-bank-statement-October.pdf', 'bank_statement', 'review', {
    documentDate: '2026-10-31', counterparty: 'Nordlicht Demo Bank', reference: 'NOR-BANK-1026',
  }, {
    'Opening balance': '12500.00 EUR',
    'Closing balance': '12800.00 EUR',
    'Transaction 1': '2026-10-18 · Customer receipt · Credit: 500.00 EUR',
    'Transaction 2': '2026-10-24 · Supplier payment · Debit: 200.00 EUR',
  }),

  documentRecord(profiles[2], 'PAL-SALES-221', 'Palm-Grove-export-invoice-221.pdf', 'sales_invoice', 'approved', {
    documentDate: '2026-10-11', counterparty: 'Desert Gate Retail LLC', reference: 'PAL-SALES-221',
    netAmount: '24000.00', vatRate: '5', vatAmount: '1200.00', grossAmount: '25200.00',
  }, {}, 'paid'),
  documentRecord(profiles[2], 'PAL-SALES-230', 'Palm-Grove-distribution-invoice-230.pdf', 'sales_invoice', 'review', {
    documentDate: '2026-10-17', counterparty: 'Oasis Market LLC', reference: 'PAL-SALES-230',
    netAmount: '8000.00', vatRate: '5', vatAmount: '400.00', grossAmount: '8400.00',
  }, {}, 'unpaid'),
  documentRecord(profiles[2], 'PAL-PUR-090', 'Palm-Grove-freight-invoice-090.pdf', 'purchase_invoice', 'approved', {
    documentDate: '2026-10-19', counterparty: 'Gulf Freight Services', reference: 'PAL-PUR-090',
    netAmount: '3600.00', vatRate: '5', vatAmount: '180.00', grossAmount: '3780.00',
  }, {}, 'paid'),
  documentRecord(profiles[2], 'PAL-BANK-1026', 'Palm-Grove-bank-statement-October.pdf', 'bank_statement', 'approved', {
    documentDate: '2026-10-20', counterparty: 'Emirates Demo Bank', reference: 'PAL-BANK-1026',
  }, {
    'Opening balance': '82000.00 AED',
    'Closing balance': '107420.00 AED',
    'Transaction 1': '2026-10-11 · Desert Gate Retail LLC · Credit: 25200.00 AED',
    'Transaction 2': '2026-10-19 · Gulf Freight Services · Debit: 3780.00 AED',
  }),
  documentRecord(profiles[2], 'PAL-PAY-0926', 'Palm-Grove-payroll-September.pdf', 'payroll', 'approved', {
    documentDate: '2026-09-30', counterparty: '3 employees', reference: 'PAL-PAY-0926',
  }, { 'Pay period': 'September 2026', 'Gross payroll': '36500.00 AED', 'Deductions': '4200.00 AED', 'Net payroll': '32300.00 AED' }),
  documentRecord(profiles[2], 'PAL-TAX-440', 'Palm-Grove-tax-authority-letter.pdf', 'correspondence', 'action_required', {
    documentDate: '2026-10-12', counterparty: 'Federal Tax Authority', reference: 'FTA-2026-440',
    description: 'VAT return filing reminder for quarter ending September 2026.',
  }, { 'Letter summary': 'File the VAT return for the quarter ending 2026-09-30 by 2026-10-28.' }),
];

export function clientProfileFor(email: string): ClientDemoProfile {
  const normEmail = (email || '').trim().toLowerCase();

  // 1. Check active demo session if in browser
  if (typeof window !== 'undefined') {
    try {
      const session = readDemoSession();
      if (session && (session.email?.toLowerCase() === normEmail || session.userName?.toLowerCase() === normEmail || !normEmail)) {
        const comp = session.userName || 'Muster GmbH';
        const adv = session.advisorId || '7';
        const firm = session.advisorFirm || (adv === '5' ? 'Advisor Firm 5' : 'FinTax Consulting');
        return {
          id: session.email || email,
          name: comp,
          company: comp,
          email: session.email || email,
          country: 'Germany',
          currency: 'EUR',
          advisorId: adv,
          advisorFirm: firm,
          registrationNumber: 'HRB 104822',
          industry: 'Commercial and Consulting',
          period: '2026',
          payroll: { month: 'February 2026', employees: 2, gross: 8500, deductions: 1700, net: 6800 },
          missingDocuments: [],
          tasks: [],
        };
      }
    } catch {}

    // 2. Check admin client accounts in safeStorage
    try {
      const saved = safeStorage.getItem('fintax-admin-clients');
      if (saved) {
        const localClients = JSON.parse(saved) as any[];
        const match = localClients.find(
          (c) => (c.email || '').toLowerCase() === normEmail || (c.username || '').toLowerCase() === normEmail || (c.company || '').toLowerCase() === normEmail
        );
        if (match) {
          const comp = match.company || match.name || match.username || 'Client';
          return {
            id: match.email || match.username,
            name: comp,
            company: comp,
            email: match.email || `${match.username}@fintax.client`,
            country: match.country || 'Germany',
            currency: match.currency || 'EUR',
            advisorId: match.advisorId || '7',
            advisorFirm: match.advisorFirm || 'FinTax Consulting',
            registrationNumber: match.client_folder || 'HRB 104822',
            industry: 'Services',
            period: '2026',
            payroll: { month: '', employees: 0, gross: 0, deductions: 0, net: 0 },
            missingDocuments: [],
            tasks: [],
          };
        }
      }
    } catch {}
  }

  // 3. Match from DEMO_CLIENTS
  const found = DEMO_CLIENTS.find(
    (c) => c.email.toLowerCase() === normEmail || c.id.toLowerCase() === normEmail || c.name.toLowerCase() === normEmail || c.company.toLowerCase() === normEmail
  );
  if (found) {
    const comp = found.company || found.name;
    return {
      id: found.email,
      name: comp,
      company: comp,
      email: found.email,
      country: found.country || 'Germany',
      currency: found.currency || 'EUR',
      advisorId: found.advisorId || '7',
      advisorFirm: found.advisorFirm || 'FinTax Consulting',
      registrationNumber: 'HRB 104822',
      industry: 'Office & Consulting',
      period: '2026',
      payroll: { month: '', employees: 0, gross: 0, deductions: 0, net: 0 },
      missingDocuments: [],
      tasks: [],
    };
  }

  // Fallback: derive company name from active session or email
  const activeSess = readDemoSession();
  const derivedName = activeSess?.userName || (normEmail ? normEmail.split('@')[0].replace(/[^a-zA-Z0-9]/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()) : 'Client Workspace');
  const derivedEmail = activeSess?.email || email || 'client@fintax.client';
  const derivedAdvisor = activeSess?.advisorId || '7';
  const derivedFirm = activeSess?.advisorFirm || 'FinTax Consulting';
  return {
    id: derivedEmail,
    name: derivedName,
    company: derivedName,
    email: derivedEmail,
    country: 'Germany',
    currency: 'EUR',
    advisorId: derivedAdvisor,
    advisorFirm: derivedFirm,
    registrationNumber: activeSess?.clientFolder || '',
    industry: 'Business Services',
    period: '2026',
    payroll: { month: '', employees: 0, gross: 0, deductions: 0, net: 0 },
    missingDocuments: [],
    tasks: [],
  };
}
