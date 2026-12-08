import type { DemoCategory } from '../shared/demoWorkflow';
import type { ClientArea } from './clientUi';

type UploadType = { id: string; label: [string, string, string]; category: DemoCategory };

export const AREA_CHECKBOXES: Record<ClientArea, UploadType[]> = {
  formation: [
    { id: 'f-id', label: ['ID card / Passport', 'Personalausweis / Reisepass', 'بطاقة الهوية / جواز السفر'], category: 'identity_document' },
    { id: 'f-license', label: ['Business registration', 'Gewerbeanmeldung', 'تسجيل النشاط التجاري'], category: 'company_formation' },
    { id: 'f-register', label: ['Commercial register extract', 'Handelsregisterauszug', 'مستخرج السجل التجاري'], category: 'commercial_register' },
    { id: 'f-articles', label: ['Articles of association', 'Gesellschaftsvertrag', 'عقد تأسيس الشركة'], category: 'company_formation' },
    { id: 'f-tax-number', label: ['Tax number', 'Steuernummer', 'الرقم الضريبي'], category: 'other' },
    { id: 'f-iban', label: ['Bank details (IBAN)', 'Bankverbindung (IBAN)', 'بيانات البنك (IBAN)'], category: 'other' },
    { id: 'f-social-security', label: ['Social security documents', 'Sozialversicherungsnachweise', 'مستندات الضمان الاجتماعي'], category: 'payroll' },
    { id: 'f-other', label: ['Other', 'Sonstiges', 'أخرى'], category: 'other' },
  ],
  payroll: [
    { id: 'p-payslips', label: ['Payslips', 'Lohnabrechnungen', 'قسائم الرواتب'], category: 'payroll' },
    { id: 'p-reports', label: ['Payroll Reports', 'Lohnberichte', 'تقارير الرواتب'], category: 'payroll' },
    { id: 'p-salary-cert', label: ['Salary Certificates', 'Gehaltsbescheinigungen', 'شهادات الراتب'], category: 'payroll' },
    { id: 'p-overtime', label: ['Overtime Records', 'Überstundennachweise', 'سجلات العمل الإضافي'], category: 'timesheet' },
    { id: 'p-allowances', label: ['Allowances & Deductions', 'Zulagen & Abzüge', 'البدلات والاستقطاعات'], category: 'payroll' },
    { id: 'p-wps', label: ['WPS / SIF Files', 'WPS / SIF-Dateien', 'ملفات WPS / SIF'], category: 'payroll' },
    { id: 'p-settlement', label: ['Final Settlement', 'Endabrechnung', 'التسوية النهائية'], category: 'payroll' },
    { id: 'p-others', label: ['Others', 'Sonstiges', 'أخرى'], category: 'other' },
  ],
  accounting: [
    { id: 'a-bank', label: ['Bank statements', 'Kontoauszüge', 'كشوف الحساب البنكي'], category: 'bank_statement' },
    { id: 'a-cash', label: ['Cash Statement', 'Kassenbericht / Barbelege', 'كشف الصندوق / النقدية'], category: 'cash_book' },
  ],
  correspondence: [
    { id: 'c-authority', label: ['Letters from authorities', 'Behördenschreiben', 'خطابات الجهات الرسمية'], category: 'correspondence' },
    { id: 'c-contract', label: ['Contracts / lease agreements', 'Verträge / Mietverträge', 'العقود / عقود الإيجار'], category: 'contract' },
    { id: 'c-other', label: ['Other documents', 'Sonstige Unterlagen', 'مستندات أخرى'], category: 'other_correspondence' },
  ],
};

export function uploadTypeForCategory(area: ClientArea, category: DemoCategory): string {
  return AREA_CHECKBOXES[area].find((item) => item.category === category)?.id
    ?? AREA_CHECKBOXES[area][0].id;
}
