export interface ParsedCashStatementTransaction {
  date: string;
  description: string;
  direction: 'income' | 'expense';
  amount: number;
}

export interface ParsedCashStatement {
  openingBalance: number;
  closingBalance: number;
  totalIn: number;
  totalOut: number;
  transactions: ParsedCashStatementTransaction[];
}

interface CashStatementOcrRecord {
  raw_text: string;
  ocr_confidence: number;
  entities?: { currency?: string };
}

export function parseOcrMoney(value: string): number | null {
  const raw = value.trim().replace(/[^\d,.-]/g, '');
  if (!/\d/.test(raw)) return null;

  const commaIndex = raw.lastIndexOf(',');
  const dotIndex = raw.lastIndexOf('.');
  let normalized = raw;
  if (commaIndex >= 0 && dotIndex >= 0) {
    normalized = commaIndex > dotIndex
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw.replace(/,/g, '');
  } else if (commaIndex >= 0) {
    normalized = raw.replace(',', '.');
  }

  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

export function looksLikeCashStatement(fileName: string, rawText: string): boolean {
  return /cash[\s_-]*(?:statement|book|report)|kassen(?:buch|bericht)/i.test(`${fileName}\n${rawText}`);
}

function parseOcrDate(value: string): string | null {
  const iso = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  const localized = value.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  const match = iso
    ? { year: iso[1], month: iso[2], day: iso[3] }
    : localized
      ? { day: localized[1], month: localized[2], year: localized[3] }
      : null;
  if (!match) return null;

  const year = Number(match.year);
  const month = Number(match.month);
  const day = Number(match.day);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${match.year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseCashStatementOcr(
  fileName: string,
  record: CashStatementOcrRecord,
): ParsedCashStatement | null {
  const currency = record.entities?.currency?.toUpperCase();
  if (
    !Number.isFinite(record.ocr_confidence) ||
    record.ocr_confidence < 0.65 ||
    (currency && currency !== 'EUR') ||
    (!currency && !/(?:\bEUR\b|€)/i.test(record.raw_text))
  ) {
    return null;
  }

  const lines = record.raw_text.replace(/[−–]/g, '-').split(/\r?\n/).map((line) => line.trim());
  const findBalance = (label: RegExp): number | null => {
    const index = lines.findIndex((line) => label.test(line));
    if (index < 0) return null;
    for (const candidate of [lines[index], lines[index + 1] || '']) {
      const match = candidate.match(/([-+]?\s*€?\s*\d[\d.,]*[.,]\d{2})\s*(?:EUR|€)?\s*$/i);
      if (match) return parseOcrMoney(match[1]);
    }
    return null;
  };

  const openingBalance = findBalance(/(?:opening|starting) balance|anfangsbestand/i);
  const closingBalance = findBalance(/(?:closing|ending) balance|(?:kassen)?endbestand|schlussbestand/i);
  if (openingBalance === null || closingBalance === null) return null;

  const transactions: ParsedCashStatementTransaction[] = [];
  for (const line of lines) {
    const match = line.match(
      /^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})\s+(.+?)\s+([-+]?\s*€?\s*\d[\d.,]*[.,]\d{2})\s*(?:EUR|€)?$/i,
    );
    if (!match) continue;

    const date = parseOcrDate(match[1]);
    const signedAmount = parseOcrMoney(match[3]);
    const description = match[2].trim();
    if (!date || signedAmount === null || signedAmount === 0 || !description) continue;
    transactions.push({
      date,
      description,
      direction: signedAmount > 0 ? 'income' : 'expense',
      amount: Math.abs(signedAmount),
    });
  }

  if (!transactions.length) return null;
  const totalIn = Math.round(
    transactions.reduce(
      (total, transaction) => total + (transaction.direction === 'income' ? transaction.amount : 0),
      0,
    ) * 100,
  ) / 100;
  const totalOut = Math.round(
    transactions.reduce(
      (total, transaction) => total + (transaction.direction === 'expense' ? transaction.amount : 0),
      0,
    ) * 100,
  ) / 100;
  const calculatedClosing = Math.round((openingBalance + totalIn - totalOut) * 100);
  if (calculatedClosing !== Math.round(closingBalance * 100)) return null;
  if (!looksLikeCashStatement(fileName, record.raw_text)) return null;

  return { openingBalance, closingBalance, totalIn, totalOut, transactions };
}
