export interface ExtractedCorrespondenceFields {
  sender: string;
  subject: string;
  letterDate: string;
  reference: string;
  deadline: string;
  amount: string;
  dueDate: string;
}

const DATE_PATTERN = '(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[./]\\d{1,2}[./]\\d{2,4})';

function labeledValue(text: string, labelPattern: string): string {
  return text.match(new RegExp(`(?:^|[\\r\\n])\\s*(?:${labelPattern})\\s*[:#-]?\\s*([^\\r\\n]{1,160})`, 'im'))?.[1]?.trim() ?? '';
}

function dateToIso(value: string): string {
  const match = new RegExp(`^${DATE_PATTERN}$`).exec(value.trim());
  if (!match) return '';
  let year: number;
  let month: number;
  let day: number;
  if (match[1].includes('-')) {
    [year, month, day] = match[1].split('-').map(Number);
  } else {
    const [dayText, monthText, yearText] = match[1].split(/[./]/);
    year = Number(yearText.length === 2 ? `20${yearText}` : yearText);
    month = Number(monthText);
    day = Number(dayText);
  }
  const timestamp = Date.UTC(year, month - 1, day);
  const parsed = new Date(timestamp);
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return '';
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function labeledDate(text: string, labels: string): string {
  const value = labeledValue(text, labels);
  const match = value.match(new RegExp(DATE_PATTERN));
  return match ? dateToIso(match[1]) : '';
}

function normalizedAmount(text: string): string {
  const value = text.match(/(?:betrag|nachzahlung|festgesetzt|zu zahlen|amount due|payable amount|total)\s*[:#-]?\s*(?:EUR|€)?\s*([\d][\d.,\s]*\d|[\d])\s*(?:EUR|€)?/i)?.[1];
  if (!value) return '';
  const compact = value.replace(/\s/g, '');
  if (compact.includes(',')) return compact.replace(/\./g, '').replace(',', '.');
  return compact;
}

function classifySender(text: string): string {
  const senderRules: Array<[RegExp, string]> = [
    [/\b(finanzamt|finanzverwaltung|tax office)\b/i, 'Tax office'],
    [/\b(krankenkasse|health insurance)\b/i, 'Health insurance'],
    [/\b(deutsche rentenversicherung|rentenversicherung|pension insurance|drv)\b/i, 'Pension insurance'],
    [/\b(agentur für arbeit|arbeitsagentur|employment agency)\b/i, 'Employment agency'],
    [/\b(zoll|customs)\b/i, 'Customs'],
    [/\b(ihk|hwk|handwerkskammer|industrie- und handelskammer)\b/i, 'Chamber of Commerce'],
    [/\b(berufsgenossenschaft|trade association|bg)\b/i, 'Trade association'],
  ];
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const [pattern, category] of senderRules) {
    const senderLine = lines.find((line) => pattern.test(line));
    if (senderLine) return senderLine.slice(0, 160);
    if (pattern.test(text)) return category;
  }
  return '';
}

export function extractCorrespondenceFields(text: string): ExtractedCorrespondenceFields {
  return {
    sender: classifySender(text),
    subject: labeledValue(text, 'betreff|subject|re(?=\\s*[:#-])'),
    letterDate: labeledDate(text, 'datum|date|bescheiddatum|assessment date'),
    reference: labeledValue(text, 'aktenzeichen|geschäftszeichen|reference|file number|az\\.'),
    deadline: labeledDate(text, 'frist bis|einspruch bis|antwort bis|deadline|reply by'),
    amount: normalizedAmount(text),
    dueDate: labeledDate(text, 'fällig am|zahlbar bis|zahlungsfrist|due date|pay by'),
  };
}

export function isManualEntryFallbackError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  const code = error.code;
  return code === 'unreadable_document' || code === 'ocr_failed';
}
