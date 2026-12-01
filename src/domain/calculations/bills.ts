/**
 * Selecting Fixed Cost occurrences for overviews and reminders.
 */
import { addDays, diffDays as daysBetween, type LocalDate } from '../dates.ts';
import type { FixedCost, FixedCostOccurrence } from '../entities/index.ts';
import { deriveOccurrenceStatus, type OccurrenceDisplayStatus } from '../recurrence.ts';

export interface OccurrenceView extends FixedCostOccurrence {
  displayStatus: OccurrenceDisplayStatus;
  daysUntilDue: number;
}


export function toOccurrenceView(o: FixedCostOccurrence, today: LocalDate): OccurrenceView {
  return { ...o, displayStatus: deriveOccurrenceStatus(o.status, o.dueDate, today), daysUntilDue: daysBetween(today, o.dueDate) };
}

/** Pending occurrences that are overdue or due within `withinDays` days (sorted by due date). */
export function upcomingBills(
  occurrences: readonly FixedCostOccurrence[],
  today: LocalDate,
  withinDays: number,
): OccurrenceView[] {
  const until = addDays(today, withinDays);
  return occurrences
    .filter((o) => o.status === 'pending' && o.dueDate <= until)
    .map((o) => toOccurrenceView(o, today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id));
}

/**
 * Occurrences whose reminder should go out today: pending, and today is
 * `remindDaysBefore` days before due, or the due date itself, or overdue by exactly 1 day.
 * The scheduler records sends per occurrence, so repeated runs are safe.
 */
export function billsToRemind(
  occurrences: readonly FixedCostOccurrence[],
  fixedCosts: readonly FixedCost[],
  today: LocalDate,
): OccurrenceView[] {
  const costById = new Map(fixedCosts.map((f) => [f.id, f]));
  return occurrences
    .filter((o) => {
      if (o.status !== 'pending') return false;
      const cost = costById.get(o.fixedCostId);
      if (!cost || cost.status !== 'active') return false;
      const d = daysBetween(today, o.dueDate);
      return d === cost.remindDaysBefore || d === 0 || d === -1;
    })
    .map((o) => toOccurrenceView(o, today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/**
 * What a recurring bill costs per month on average, in satang (rounded half up):
 * weekly ×52/12, every N days ×365/(12N), yearly ÷12, every N months ÷N.
 * Paused/ended bills cost 0.
 */
export function monthlyEquivalentSatang(fc: Pick<FixedCost, 'amountSatang' | 'frequency' | 'interval' | 'status'>): number {
  if (fc.status !== 'active') return 0;
  const n = Math.max(1, fc.interval);
  const a = fc.amountSatang;
  const div = (num: number, den: number) => Math.floor((num * 2 + den) / (den * 2)); // round half up, integers only
  switch (fc.frequency) {
    case 'weekly':
      return div(a * 52, 12 * n);
    case 'monthly':
      return div(a, n);
    case 'yearly':
      return div(a, 12 * n);
    case 'custom':
      return div(a * 365, 12 * n);
    default:
      return 0;
  }
}

export interface BillTotals {
  /** number of active bills */
  activeCount: number;
  /** sum of every active bill's monthly equivalent */
  monthlySatang: number;
  /** pending bills due within the next `withinDays` days, overdue included */
  dueSoonSatang: number;
  dueSoonCount: number;
  overdueSatang: number;
}

export function billTotals(
  fixedCosts: readonly FixedCost[],
  pending: readonly FixedCostOccurrence[],
  today: LocalDate,
  withinDays = 30,
): BillTotals {
  const active = fixedCosts.filter((f) => f.status === 'active');
  const activeIds = new Set(fixedCosts.map((f) => f.id));
  const until = addDays(today, withinDays);
  const soon = pending.filter((o) => o.status === 'pending' && activeIds.has(o.fixedCostId) && o.dueDate <= until);
  const overdue = soon.filter((o) => o.dueDate < today);
  return {
    activeCount: active.length,
    monthlySatang: active.reduce((s, f) => s + monthlyEquivalentSatang(f), 0),
    dueSoonSatang: soon.reduce((s, o) => s + o.amountSatang, 0),
    dueSoonCount: soon.length,
    overdueSatang: overdue.reduce((s, o) => s + o.amountSatang, 0),
  };
}
