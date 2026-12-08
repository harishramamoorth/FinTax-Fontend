const DAY_MS = 24 * 60 * 60 * 1000;

function parseDateOnly(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return timestamp;
}

export function daysUntilDeadline(deadline: string | null | undefined, today = new Date()): number | null {
  if (!deadline) return null;
  const dueAt = parseDateOnly(deadline);
  if (dueAt === null) return null;
  const todayAt = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((dueAt - todayAt) / DAY_MS);
}

export function deadlineTone(daysLeft: number | null): 'urgent' | 'soon' | 'normal' | 'none' {
  if (daysLeft === null) return 'none';
  if (daysLeft <= 7) return 'urgent';
  if (daysLeft <= 14) return 'soon';
  return 'normal';
}

export interface CorrespondenceActionState {
  status: string;
  deadline?: string | null;
  isAssessment?: boolean;
  assessmentChecked?: boolean;
  amount?: number;
  paidMarked?: boolean;
}

export function isCorrespondenceActionNeeded(letter: CorrespondenceActionState, today = new Date()): boolean {
  const assessmentUnpaid = letter.isAssessment === true
    && letter.assessmentChecked === true
    && Number(letter.amount) > 0
    && letter.paidMarked !== true;
  if (assessmentUnpaid) return true;
  if (letter.status === 'Done' || letter.status === 'done' || letter.status === 'approved') return false;
  const daysLeft = daysUntilDeadline(letter.deadline, today);
  return daysLeft !== null && daysLeft <= 14;
}
