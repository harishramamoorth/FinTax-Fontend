'use client';

import React, { memo } from 'react';
import { formatMoneyLocale } from '@/lib/ibanAndCurrency';
import type { MoneyTransactionItem } from '@/services/moneyTracking';

export function txStatusBadge(status: MoneyTransactionItem['status']) {
  if (status === 'matched') {
    return <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">✓ Matched</span>;
  }
  if (status === 'partial') {
    return <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-700">◑ Partial</span>;
  }
  if (status === 'pending') {
    return <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">○ Pending</span>;
  }
  return <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">! Needs Receipt</span>;
}

interface MoneyTxRowProps {
  tx: MoneyTransactionItem;
  active: boolean;
  checked: boolean;
  onOpen: (id: string) => void;
  onToggle: (id: string, checked: boolean) => void;
}

const SEPA_PREFIX_RE = /^(?:EURO-UEBERWEISUNG|UEBERWEISUNG|AUSLANDSGESCHAEFT|LASTSCHRIFT|SEPA-LASTSCHRIFT|BASISLASTSCHRIFT|GUTSCHRIFT|KARTENZAHLUNG)(?:\s+PN\s*:\s*\d+)?\s*/i;

function formatTxHeadline(tx: MoneyTransactionItem): { title: string; subtitle: string } {
  const raw = (tx.description || '').trim();
  const stripped = raw.replace(SEPA_PREFIX_RE, '').trim();
  const cp = (tx.counterparty || '').trim();
  const title = cp || stripped.split(/\s{2,}|\s·\s|\s\|\s/)[0] || raw || 'Transaction';
  const subtitle = raw && raw !== title ? raw : '';
  return { title, subtitle };
}

/**
 * One ledger row. Memoized: selecting a row or ticking a checkbox re-renders
 * only the rows whose own props changed, not the whole table.
 */
function MoneyTxRow({ tx, active, checked, onOpen, onToggle }: MoneyTxRowProps) {
  const isOut = Number(tx.amount_out) > 0;
  const amount = isOut ? -Number(tx.amount_out) : Number(tx.amount_in);
  const { title, subtitle } = formatTxHeadline(tx);
  return (
    <tr
      onClick={() => onOpen(tx.id)}
      className={`cursor-pointer transition ${active ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'}`}
    >
      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          aria-label={`Select ${title}`}
          checked={checked}
          onChange={(e) => onToggle(tx.id, e.target.checked)}
        />
      </td>
      <td className="whitespace-nowrap px-3 py-2 font-mono">{tx.date}</td>
      <td className="max-w-xs px-3 py-2">
        <p className="truncate font-semibold text-slate-900">{title}</p>
        {subtitle && (
          <p className="truncate text-[11px] text-slate-500">{subtitle}</p>
        )}
        {tx.suggested_matches.length > 0 && (
          <span className="text-[10px] font-bold text-blue-700">{tx.suggested_matches.length} suggested match(es)</span>
        )}
      </td>
      <td className={`whitespace-nowrap px-3 py-2 text-right font-mono font-bold tabular-nums ${isOut ? 'text-rose-700' : 'text-emerald-700'}`}>
        {formatMoneyLocale(amount, tx.currency)}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums">
        {formatMoneyLocale(tx.matched_amount, tx.currency)}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold tabular-nums text-rose-700">
        {Number(tx.difference) > 0 ? formatMoneyLocale(tx.difference, tx.currency) : '—'}
      </td>
      <td className="whitespace-nowrap px-3 py-2">{txStatusBadge(tx.status)}</td>
    </tr>
  );
}

export default memo(MoneyTxRow);
