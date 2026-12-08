import type { AssistantLanguage } from '../clientAssistant';
import type { PortalLanguage } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import type { PortalItemType } from './itemTypes';
import type { ItemWorkflowStatus } from './clientStatus';

/**
 * Exact client-facing sentences per item type and status, matching the staff back-office
 * violet-box specification in Part A / Part E.
 */
export function getClientStatusMessage(
  type: PortalItemType,
  status: ItemWorkflowStatus,
  lang: PortalLanguage | AssistantLanguage,
  customQuestion?: string,
): string {
  if (status === 'Rückfrage') {
    if (customQuestion?.trim()) return customQuestion.trim();
    return t3(
      lang,
      'FinTax has a question about this submission. Please check and reply.',
      'FinTax hat eine Rückfrage zu Ihrer Einreichung. Bitte prüfen und antworten.',
      'لدى FinTax استفسار حول هذا الطلب. يرجى المراجعة والرد.',
    );
  }

  switch (type) {
    case 'stamm':
      if (status === 'Neu') {
        return t3(lang, 'Company documents received. FinTax will review them shortly.', 'Stammdaten erhalten. FinTax prüft diese in Kürze.', 'تم استلام بيانات الشركة. ستقوم FinTax بمراجعتها قريباً.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'FinTax is setting up your company master data.', 'FinTax richtet Ihre Unternehmensdaten ein.', 'تقوم FinTax بإعداد بيانات شركتك الأساسية.');
      }
      return t3(lang, 'Your company master data is verified and stored.', 'Ihre Stammdaten sind vollständig geprüft und hinterlegt.', 'تم التحقق من بيانات شركتك وحفظها.');

    case 'contract':
      if (status === 'Neu') {
        return t3(lang, 'Contract received for review.', 'Vertrag zur Prüfung eingegangen.', 'تم استلام العقد للمراجعة.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'FinTax is setting up your contract in bookkeeping.', 'FinTax legt Ihren Vertrag in der Buchhaltung an.', 'تقوم FinTax بتسجيل عقدك في المحاسبة.');
      }
      return t3(lang, 'Contract filed and active for monthly accounting.', 'Vertrag abgelegt und für die laufende Buchhaltung aktiv.', 'تم حفظ العقد وتفعيله للمحاسبة الشهرية.');

    case 'letter':
      if (status === 'Neu') {
        return t3(lang, 'Authority letter received. Advisor notified.', 'Behördenpost eingegangen. Berater wurde informiert.', 'تم استلام الخطاب الرسمي وإشعار المستشار.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'Your advisor is reviewing this letter and preparing the response.', 'Ihr Berater prüft das Schreiben und bereitet die Antwort vor.', 'يقوم مستشارك بمراجعة الخطاب وإعداد الرد.');
      }
      return t3(lang, 'Letter handled. See advisor notes and archived copy.', 'Schreiben erledigt. Hinweise und Kopie sind hinterlegt.', 'تم إنجاز الخطاب. راجع ملاحظات المستشار والنسخة المحفوظة.');

    case 'cash':
      if (status === 'Neu') {
        return t3(lang, 'Cash book received. FinTax is checking your entries.', 'Kassenbuch eingegangen. FinTax prüft Ihre Einträge.', 'تم استلام دفتر الصندوق. FinTax تفحص قيودك.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'FinTax is reconciling your cash book receipts.', 'FinTax stimmt Ihre Kassenbelege ab.', 'تقوم FinTax بمطابقة إيصالات الصندوق.');
      }
      return t3(lang, 'Monthly cash book verified and posted.', 'Monatliches Kassenbuch geprüft und verbucht.', 'تمت مراجعة دفتر الصندوق الشهري وترحيله.');

    case 'receipts':
      if (status === 'Neu') {
        return t3(lang, 'Bank statements and receipts received.', 'Kontoauszüge und Belege eingegangen.', 'تم استلام كشوف الحساب والإيصالات.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'FinTax is matching your bank lines with receipts.', 'FinTax ordnet Ihre Kontobewegungen den Belegen zu.', 'تقوم FinTax بمطابقة حركات البنك مع الإيصالات.');
      }
      return t3(lang, 'Bookkeeping for this period is up to date.', 'Die Buchhaltung für diesen Zeitraum ist abgeschlossen.', 'المحاسبة لهذه الفترة محدثة ومكتملة.');

    case 'sofort':
      if (status === 'Neu') {
        return t3(lang, 'Immediate notification received with priority.', 'Sofortmeldung mit Priorität eingegangen.', 'تم استلام الإبلاغ الفوري بأولوية قصوى.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'FinTax is submitting the immediate notification to pension insurance.', 'FinTax übermittelt die Sofortmeldung an die Rentenversicherung.', 'تقوم FinTax بإرسال الإبلاغ الفوري للتأمينات.');
      }
      return t3(lang, 'Immediate notification submitted and confirmed. Now complete onboarding documents.', 'Sofortmeldung gemeldet und bestätigt. Bitte nun Einstellungsunterlagen vervollständigen.', 'تم تقديم الإبلاغ الفوري وتأكيده. يرجى الآن استكمال مستندات التعيين.');

    case 'newEmp':
      if (status === 'Neu') {
        return t3(lang, 'New employee onboarding received.', 'Neueinstellung eingegangen.', 'تم استلام بيانات الموظف الجديد.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'Payroll team is registering the new employee with ELStAM and health insurance.', 'Die Lohnabteilung meldet den neuen Mitarbeiter bei ELStAM und Krankenkasse an.', 'يقوم فريق الرواتب بتسجيل الموظف الجديد لدى التأمين والضرائب.');
      }
      return t3(lang, 'Employee registered and ready for monthly payroll.', 'Mitarbeiter angemeldet und für die Lohnabrechnung aktiv.', 'تم تسجيل الموظف وجاهز للرواتب الشهرية.');

    case 'sick':
      if (status === 'Neu') {
        return t3(lang, 'Sick leave notice received.', 'Krankmeldung eingegangen.', 'تم استلام إشعار الإجازة المرضية.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'FinTax is checking the eAU and U1 reimbursement.', 'FinTax prüft die eAU und den U1-Erstattungsantrag.', 'تفحص FinTax الشهادة المرضية وطلب التعويض.');
      }
      return t3(lang, 'Sick leave recorded in payroll.', 'Krankmeldung in der Lohnabrechnung erfasst.', 'تم تسجيل الإجازة المرضية في الرواتب.');

    case 'change':
      if (status === 'Neu') {
        return t3(lang, 'Employee change request received.', 'Änderungsmeldung eingegangen.', 'تم استلام طلب تعديل بيانات الموظف.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'Payroll team is updating contract/salary data.', 'Lohnabteilung aktualisiert Vertrags- und Gehaltsdaten.', 'يقوم فريق الرواتب بتحديث بيانات العقد والراتب.');
      }
      return t3(lang, 'Employee change applied for the upcoming payroll run.', 'Änderung für den nächsten Lohnlauf übernommen.', 'تم تطبيق التعديل لدورة الرواتب القادمة.');

    case 'exit':
      if (status === 'Neu') {
        return t3(lang, 'Employee exit notice received.', 'Austrittsmeldung eingegangen.', 'تم استلام إشعار نهاية الخدمة.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'FinTax is preparing final deregistration and settlement documents.', 'FinTax erstellt Abmeldung und Schlussabrechnung.', 'تُعد FinTax مستندات إلغاء التسجيل والتسوية النهائية.');
      }
      return t3(lang, 'Employee deregistered and final payslip issued.', 'Mitarbeiter abgemeldet und Schlussabrechnung erstellt.', 'تم إلغاء تسجيل الموظف وإصدار كشف الراتب النهائي.');

    case 'ts':
      if (status === 'Neu') {
        return t3(lang, 'Timesheets received.', 'Stundenzettel eingegangen.', 'تم استلام سجلات الدوام.');
      }
      if (status === 'In Bearbeitung') {
        return t3(lang, 'FinTax is calculating monthly hours and preparing payslips.', 'FinTax berechnet die Stunden und erstellt die Lohnabrechnungen.', 'تحسب FinTax ساعات العمل الشهرية وتعد قسائم الرواتب.');
      }
      return t3(lang, 'Payslips issued and available under Payroll.', 'Lohnabrechnungen erstellt und unter Lohn abrufbar.', 'صدرت قسائم الرواتب وهي متاحة في قسم الرواتب.');
  }
}
