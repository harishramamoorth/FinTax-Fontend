'use client';

import { useState, type FormEvent } from 'react';
import { useCreateClientAreaRecord } from '../../api/clientAreaQueries';
import type { JsonObject } from '../../api/clientAreaApi';
import type { AssistantLanguage } from '../../domain/clientAssistant';
import { t3 } from '../../clientPageUtils';
import type { ClientPortalAreaKey } from '../portal/types';

export interface ClientAreaFormField {
  key: string;
  label: string;
  type?: 'text' | 'date' | 'month' | 'number' | 'email' | 'select' | 'textarea';
  required?: boolean;
  min?: string;
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
}

export default function ClientAreaRecordComposer({
  area,
  lang,
  recordType,
  title,
  description,
  fields,
}: {
  area: ClientPortalAreaKey;
  lang: AssistantLanguage;
  recordType: string;
  title: string;
  description: string;
  fields: ClientAreaFormField[];
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const createRecord = useCreateClientAreaRecord(area);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const action = formData.get('action') === 'submit' ? 'submitted' : 'draft';
    const data: JsonObject = {};
    for (const field of fields) {
      const value = String(formData.get(field.key) || '').trim();
      if (value) data[field.key] = value;
    }

    setError('');
    try {
      await createRecord.mutateAsync({ record_type: recordType, status: action, data });
      setValues({});
    } catch (reason) {
      setError(reason instanceof Error
        ? reason.message
        : t3(lang, 'Could not save this item.', 'Eintrag konnte nicht gespeichert werden.', 'تعذر حفظ هذا العنصر.'));
    }
  };

  const updateField = (key: string, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--portal-line)] bg-[var(--portal-card)] p-4 sm:p-5">
      <header>
        <h2 className="m-0 text-base font-bold text-[var(--portal-ink)]">{title}</h2>
        <p className="m-0 mt-1 text-sm leading-relaxed text-[var(--portal-muted)]">{description}</p>
      </header>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <label key={field.key} className={`block space-y-1.5 text-start ${field.type === 'textarea' ? 'sm:col-span-2' : ''}`}>
            <span className="text-xs font-semibold text-[var(--portal-muted)]">
              {field.label}{field.required && <span aria-hidden="true"> *</span>}
            </span>
            {field.type === 'select' ? (
              <select
                name={field.key}
                value={values[field.key] || ''}
                required={field.required}
                onChange={(event) => updateField(field.key, event.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] px-3 text-sm text-[var(--portal-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--portal-primary)]"
              >
                <option value="">{t3(lang, 'Choose…', 'Bitte wählen…', 'اختر…')}</option>
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            ) : field.type === 'textarea' ? (
              <textarea
                name={field.key}
                value={values[field.key] || ''}
                required={field.required}
                placeholder={field.placeholder}
                rows={3}
                onChange={(event) => updateField(field.key, event.target.value)}
                className="w-full rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] p-3 text-sm text-[var(--portal-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--portal-primary)]"
              />
            ) : (
              <input
                name={field.key}
                type={field.type || 'text'}
                value={values[field.key] || ''}
                required={field.required}
                min={field.min}
                placeholder={field.placeholder}
                onChange={(event) => updateField(field.key, event.target.value)}
                className="min-h-11 w-full rounded-xl border border-[var(--portal-line)] bg-[var(--portal-card)] px-3 text-sm text-[var(--portal-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--portal-primary)]"
              />
            )}
          </label>
        ))}
        {error && <p role="alert" className="m-0 text-sm text-[var(--portal-danger)] sm:col-span-2">{error}</p>}
        <footer className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap justify-end gap-2 border-t border-[var(--portal-line)] bg-[var(--portal-card)]/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:col-span-2 sm:mx-0 sm:mb-0 sm:rounded-b-2xl sm:px-0 sm:pb-0 sm:pt-3">
          <button
            type="submit"
            name="action"
            value="draft"
            disabled={createRecord.isPending}
            className="min-h-11 rounded-xl border border-[var(--portal-line)] px-4 text-sm font-semibold text-[var(--portal-ink)] disabled:opacity-50"
          >
            {t3(lang, 'Save draft', 'Entwurf speichern', 'حفظ المسودة')}
          </button>
          <button
            type="submit"
            name="action"
            value="submit"
            disabled={createRecord.isPending}
            className="min-h-11 rounded-xl bg-[var(--portal-primary)] px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {createRecord.isPending
              ? t3(lang, 'Saving…', 'Wird gespeichert…', 'جارٍ الحفظ…')
              : t3(lang, 'Send to FinTax', 'An FinTax senden', 'إرسال إلى FinTax')}
          </button>
        </footer>
      </form>
    </section>
  );
}
