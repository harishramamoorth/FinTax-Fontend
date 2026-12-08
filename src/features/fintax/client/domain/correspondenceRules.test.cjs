const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deadlineTone, daysUntilDeadline, isCorrespondenceActionNeeded } = require('./correspondenceRules.ts');
const { extractCorrespondenceFields, isManualEntryFallbackError } = require('./correspondenceOcr.ts');

const today = new Date(2026, 11, 8, 12);

test('deadline badge uses calendar days and marks seven days or less urgent', () => {
  assert.equal(daysUntilDeadline('2026-12-08', today), 0);
  assert.equal(deadlineTone(daysUntilDeadline('2026-12-15', today)), 'urgent');
  assert.equal(deadlineTone(daysUntilDeadline('2026-12-16', today)), 'soon');
  assert.equal(deadlineTone(daysUntilDeadline('2026-12-22', today)), 'soon');
  assert.equal(deadlineTone(daysUntilDeadline('2026-12-23', today)), 'normal');
});

test('invalid or missing deadlines do not produce a countdown', () => {
  assert.equal(daysUntilDeadline('', today), null);
  assert.equal(daysUntilDeadline('2026-02-29', today), null);
  assert.equal(deadlineTone(null), 'none');
});

test('action-needed includes near deadlines and checked unpaid assessments only', () => {
  assert.equal(isCorrespondenceActionNeeded({ status: 'New', deadline: '2026-12-22' }, today), true);
  assert.equal(isCorrespondenceActionNeeded({
    status: 'In progress',
    isAssessment: true,
    assessmentChecked: true,
    amount: 100,
    paidMarked: false,
  }, today), true);
  assert.equal(isCorrespondenceActionNeeded({
    status: 'Done',
    isAssessment: true,
    assessmentChecked: true,
    amount: 100,
  }, today), true);
  assert.equal(isCorrespondenceActionNeeded({
    status: 'In progress',
    isAssessment: true,
    assessmentChecked: false,
    amount: 100,
  }, today), false);
  assert.equal(isCorrespondenceActionNeeded({ status: 'Done', deadline: '2026-12-09' }, today), false);
});

test('letter OCR fields are detected and unreadable OCR is marked for manual entry', () => {
  const fields = extractCorrespondenceFields(
    'Finanzamt München\nBetreff: Umsatzsteuerbescheid\nDatum: 04.12.2026\nAktenzeichen: 123/456\nFrist bis: 20.12.2026\nNachzahlung: 1.234,56 EUR\nZahlbar bis: 31.12.2026',
  );
  assert.equal(fields.sender, 'Finanzamt München');
  assert.equal(fields.subject, 'Umsatzsteuerbescheid');
  assert.equal(fields.letterDate, '2026-12-04');
  assert.equal(fields.deadline, '2026-12-20');
  assert.equal(fields.amount, '1234.56');
  assert.equal(fields.dueDate, '2026-12-31');
  assert.equal(isManualEntryFallbackError({ code: 'unreadable_document' }), true);
  assert.equal(isManualEntryFallbackError({ code: 'invalid_pdf' }), false);
});
