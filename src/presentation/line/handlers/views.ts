/**
 * Screens shared by text queries and postback buttons. Each loads pre-calculated data from services
 * and renders a template — no financial math here.
 */
import { addDays, formatThaiShort } from '../../../domain/dates.ts';
import { dreamsCoachMessage } from '../flex/dreams.ts';
import { previousPeriod } from '../../../domain/period.ts';
import { buildAdvice, type AdviceFacts, type AdviceTopic } from '../../../application/advice/advice.ts';
import { adviceMessage } from '../flex/advice.ts';
import { getCategory, isKnownCategory, matchCustomCategory } from '../../../domain/entities/categories.ts';
import type { Transaction } from '../../../domain/entities/index.ts';
import { ValidationError, type TransactionDraft } from '../../../application/services/transaction-service.ts';
import type { Message } from '../../../infrastructure/line/messages.ts';
import type { Situation } from '../../../application/personality/rule-based.ts';
import type { HandlerContext } from '../context.ts';
import { moodForSavedTransaction, type MascotExpression } from '../mascot.ts';
import { mascotSays } from '../flex/common.ts';
import { budgetsOverviewMessage, budgetWarningMessage, goalsOverviewMessage } from '../flex/budgets-goals.ts';
import { dashboardMessage, reportsMenuMessage, summaryMessage } from '../flex/dashboard-reports.ts';
import { fixedCostOverviewMessage, upcomingBillsMessage } from '../flex/fixed-costs.ts';
import { categoryPickerMessage, confirmTransactionMessage, historyMessage, multiConfirmMessage, multiSavedMessage, transactionSavedMessage } from '../flex/transactions.ts';
import { formatBaht, sumSatang } from '../../../domain/money.ts';
import { pb } from '../flex/actions.ts';
import { billChoice } from './edit-handler.ts';
import { planStatusMessage } from '../flex/plans.ts';
import { saveFirstMessage, sweepMessage, wealthPlanMessage } from '../flex/wealth.ts';
import { inviteMessage, referralRewardMessage, streakMilestoneMessage } from '../flex/engagement.ts';
import { retryKeyFor } from '../../../application/jobs.ts';
import { SAVE_FIRST_MIN_INCOME } from '../../../domain/calculations/wealth.ts';

export async function showDashboard(ctx: HandlerContext): Promise<Message[]> {
  const v = await ctx.deps.finance.dashboard(ctx.userId, ctx.today);
  const a = v.available;
  const situation: Situation = !a.hasIncome ? 'no_income_yet' : a.isNegative ? 'balance_negative' : a.availableSatang * 10 < a.incomeSatang ? 'balance_tight' : 'balance_healthy';
  return [dashboardMessage(v, await ctx.deps.personality.comment(situation, ctx.today))];
}

export async function showDaySummary(ctx: HandlerContext, date = ctx.today): Promise<Message[]> {
  const v = await ctx.deps.finance.daySummary(ctx.userId, date);
  const none = v.totals.expenseSatang === 0;
  const situation: Situation = none ? 'daily_none' : (v.expenseChangeSatang ?? 0) < 0 ? 'spent_less_than_before' : 'daily_spent';
  const mascot: MascotExpression = none ? 'proud' : v.available?.isNegative ? 'worried' : 'happy';
  return [summaryMessage(v, await ctx.deps.personality.comment(situation, date), mascot)];
}

export async function showWeekSummary(ctx: HandlerContext): Promise<Message[]> {
  const v = await ctx.deps.finance.weekSummary(ctx.userId, ctx.today);
  const situation: Situation = (v.expenseChangeSatang ?? 0) > 0 ? 'spent_more_than_before' : 'spent_less_than_before';
  return [summaryMessage(v, await ctx.deps.personality.comment(situation, v.start), (v.expenseChangeSatang ?? 0) > 0 ? 'worried' : 'proud')];
}

export async function showMonthSummary(ctx: HandlerContext, periodKey?: string): Promise<Message[]> {
  const v = await ctx.deps.finance.monthSummary(ctx.userId, ctx.today, periodKey);
  const more = (v.expenseChangeSatang ?? 0) > 0;
  const mascot: MascotExpression = v.available?.isNegative ? 'shocked' : more ? 'worried' : 'proud';
  const out: Message[] = [summaryMessage(v, await ctx.deps.personality.comment(more ? 'spent_more_than_before' : 'spent_less_than_before', v.start), mascot)];
  // a finished period with money left → offer to sweep it into savings (once)
  if (v.end < ctx.today) {
    const user = await ctx.deps.repos.users.get(ctx.userId);
    const key = ctx.deps.finance.periodFor(user!, v.start).key;
    const l = await ctx.deps.wealth.leftover(ctx.userId, key);
    if (l.leftoverSatang >= 10_000 && !l.swept) out.push(sweepMessage(key, l.leftoverSatang));
    // the monthly coach rides along with the summary (same push, no extra quota)
    const coach = dreamsCoachMessage(await ctx.deps.dreams.list(ctx.userId, ctx.today));
    if (coach) out.push(coach);
  }
  return out;
}

export async function showReportsMenu(ctx: HandlerContext): Promise<Message[]> {
  const user = await ctx.deps.repos.users.get(ctx.userId);
  const period = ctx.deps.finance.periodFor(user!, ctx.today);
  return [reportsMenuMessage(previousPeriod(period).key)];
}

export async function showFixedCosts(ctx: HandlerContext): Promise<Message[]> {
  await ctx.deps.fixedCosts.generateForUser(ctx.userId, addDays(ctx.today, 45));
  const [items, totals] = await Promise.all([ctx.deps.fixedCosts.list(ctx.userId, ctx.today), ctx.deps.fixedCosts.totals(ctx.userId, ctx.today)]);
  return [fixedCostOverviewMessage(items, totals)];
}

export async function showUpcomingBills(ctx: HandlerContext, withinDays = 7, fromDate = ctx.today): Promise<Message[]> {
  const { bills, fixedCostNames } = await ctx.deps.finance.upcoming(ctx.userId, ctx.today, Math.max(withinDays, 0) + (fromDate > ctx.today ? 1 : 0));
  const selected = fromDate > ctx.today ? bills.filter((b) => b.dueDate === fromDate) : bills;
  const title = fromDate > ctx.today ? `${formatThaiShort(fromDate)} ต้องจ่าย` : `ภายใน ${withinDays} วัน`;
  return [upcomingBillsMessage(selected, fixedCostNames, title)];
}

export async function showBudgets(ctx: HandlerContext): Promise<Message[]> {
  const { period, statuses } = await ctx.deps.finance.budgets(ctx.userId, ctx.today);
  return [budgetsOverviewMessage(statuses, `${formatThaiShort(period.start)} – ${formatThaiShort(period.end)}`)];
}

export async function showGoals(ctx: HandlerContext): Promise<Message[]> {
  return [goalsOverviewMessage(await ctx.deps.finance.goals(ctx.userId))];
}

export async function showHistory(ctx: HandlerContext, page: number): Promise<Message[]> {
  const { items, hasMore } = await ctx.deps.txns.history(ctx.userId, page);
  return [historyMessage(items, page, hasMore, ctx.today)];
}

/**
 * Auto-categorisation: (1) the user's own past corrections win; (2) when the rules are unsure and AI is
 * configured, ask it for a category (validated against the entry type). Amounts are never touched.
 */
export async function refineCategory(ctx: HandlerContext, draft: TransactionDraft): Promise<TransactionDraft> {
  if (draft.type === 'saving' || !draft.note) return draft;
  const learned = await ctx.deps.repos.categoryRules.match(ctx.userId, draft.note);
  if (learned && isKnownCategory(learned) && !getCategory(learned).archived && getCategory(learned).kind === draft.type) {
    return { ...draft, categoryId: learned, categoryConfident: true };
  }
  // a category the user made themselves and named in the text ("กาแฟ 60" with an own "กาแฟ" category)
  const own = matchCustomCategory(draft.note, await ctx.deps.repos.categories.list(ctx.userId), draft.type);
  if (own) return { ...draft, categoryId: own.id, categoryConfident: true };
  // chat text was already shown to the AI (with context) by the text handler; avoid a second call
  if (!draft.categoryConfident && ctx.deps.ai && draft.source !== 'chat') {
    const intent = await ctx.deps.ai.interpret(draft.note).catch(() => null);
    const c = intent?.category_id;
    if (c && isKnownCategory(c) && getCategory(c).kind === draft.type) return { ...draft, categoryId: c, categoryConfident: true };
  }
  return draft;
}

/** Confident = safe to save without asking (auto-record mode). */
export function isConfident(d: TransactionDraft, today: string): boolean {
  return d.type !== 'saving' && d.categoryConfident && d.txnDate <= today;
}

/** Create a draft and show the confirmation card (+ category picker when unsure) — or save directly in auto-record mode. */
export async function proposeTransaction(ctx: HandlerContext, input: TransactionDraft): Promise<Message[]> {
  try {
    const draft = await refineCategory(ctx, input);
    // typed something that matches one of the user's bills? ask what they mean
    const bill = await billChoice(ctx, draft);
    if (bill) return bill;
    const user = await ctx.deps.repos.users.get(ctx.userId);
    if (user?.autoRecord && isConfident(draft, ctx.today)) {
      const r = await ctx.deps.txns.saveDirect(ctx.userId, draft, ctx.today);
      if (r.status === 'saved') return afterTransactionSaved(ctx, r.transaction);
      if (r.status === 'duplicate') return [mascotSays('สลิป/รายการนี้จดไปแล้ว ชิกชิกไม่บันทึกซ้ำให้นะ', 'smart')];
      if (r.status === 'invalid') return [mascotSays(`${r.error.message} ลองใหม่อีกครั้งนะ`, 'thinking')];
    }
    const pending = await ctx.deps.txns.createDraft(ctx.userId, draft, ctx.today);
    let goalName: string | undefined;
    if (draft.savingsGoalId) goalName = (await ctx.deps.repos.goals.get(ctx.userId, draft.savingsGoalId))?.name;
    const messages: Message[] = [confirmTransactionMessage(pending.id, draft, ctx.today, goalName)];
    if (!draft.categoryConfident && draft.type !== 'saving') messages.push(categoryPickerMessage(pending.id, draft.type, await ctx.deps.repos.categories.list(ctx.userId)));
    return messages;
  } catch (e) {
    if (e instanceof ValidationError) return [mascotSays(`${e.message} ลองใหม่อีกครั้งนะ`, 'thinking')];
    throw e;
  }
}

/** Success card + any budget alerts + onboarding completion. */
export async function afterTransactionSaved(ctx: HandlerContext, t: Transaction): Promise<Message[]> {
  const [dash, eng] = await Promise.all([ctx.deps.finance.dashboard(ctx.userId, ctx.today), ctx.deps.engagement.onEntryRecorded(ctx.userId)]);
  const big = t.type === 'expense' && t.amountSatang >= 500_000;
  const situation: Situation = t.type === 'income' ? 'saved_income' : t.type === 'saving' ? 'saved_saving' : big ? 'saved_expense_big' : 'saved_expense';
  const messages: Message[] = [
    transactionSavedMessage(t, ctx.today, await ctx.deps.personality.comment(situation, t.id), moodForSavedTransaction(t.type, t.amountSatang), {
      todayExpenseSatang: dash.todayExpenseSatang,
      availableSatang: dash.available.availableSatang,
      dailyAllowanceSatang: dash.available.dailyAllowanceSatang,
      streakDays: eng.streak.days,
    }),
  ];
  if (eng.milestone) messages.push(streakMilestoneMessage(eng.milestone, eng.streakRewardUntil));
  if (eng.referral) {
    messages.push(referralRewardMessage('referee', eng.referral.refereeUntil));
    await notifyReferrer(ctx, eng.referral.referrerId, eng.referral.referrerUntil);
  }
  if (t.type === 'expense') {
    for (const alert of await ctx.deps.finance.budgetAlertsFor(ctx.userId, ctx.today, t.categoryId)) {
      const sit: Situation = alert.threshold >= 100 ? 'budget_exceeded' : 'budget_warning';
      messages.push(budgetWarningMessage(alert.status, alert.threshold, await ctx.deps.personality.comment(sit, `${alert.status.budget.id}:${alert.threshold}`)));
    }
  }
  if (t.type === 'saving' && t.savingsGoalId) {
    const progress = await ctx.deps.finance.goalProgress(ctx.userId, t.savingsGoalId);
    if (progress?.isReached && progress.savedSatang - t.amountSatang < progress.goal.targetSatang) {
      messages.push(mascotSays(`${await ctx.deps.personality.comment('goal_reached', t.id)}\n🎯 ${progress.goal.name}`, 'celebrating'));
    }
  }
  if (t.type === 'income' && t.amountSatang >= SAVE_FIRST_MIN_INCOME) messages.push(saveFirstMessage(t));
  const user = await ctx.deps.repos.users.get(ctx.userId);
  if (user && user.onboarding !== 'done') {
    await ctx.deps.repos.users.setOnboarding(ctx.userId, 'done');
    if (t.type === 'income') messages.push(mascotSays('ตั้งค่าเสร็จแล้ว! ลองกดเมนู "ภาพรวม" ดูยอดใช้ได้จริงของเดือนนี้ได้เลย 🎉', 'celebrating', [pb('ภาพรวม', 'dashboard')]));
  }
  return messages.slice(0, 5);
}

export function categoryLabel(id: string): string {
  const c = getCategory(id);
  return `${c.emoji} ${c.labelTh}`;
}

export const MULTI_SAVED_KIND = 'multi_saved';

function multiTotals(items: Array<{ type: string; amountSatang: number }>) {
  return {
    expenseSatang: sumSatang(items.filter((i) => i.type === 'expense').map((i) => i.amountSatang)),
    incomeSatang: sumSatang(items.filter((i) => i.type === 'income').map((i) => i.amountSatang)),
  };
}

/** Several items from one message: one confirm card — or, in auto-record mode with all items confident, save at once. */
export async function proposeMulti(ctx: HandlerContext, inputs: TransactionDraft[]): Promise<Message[]> {
  const drafts = await Promise.all(inputs.map((d) => refineCategory(ctx, d)));
  try {
    const user = await ctx.deps.repos.users.get(ctx.userId);
    if (user?.autoRecord && drafts.every((d) => isConfident(d, ctx.today))) {
      const saved = await ctx.deps.txns.saveManyDirect(ctx.userId, drafts, ctx.today);
      return afterMultiSaved(ctx, saved);
    }
    const pending = await ctx.deps.txns.createMultiDraft(ctx.userId, drafts, ctx.today);
    return [multiConfirmMessage(pending.id, drafts, ctx.today, multiTotals(drafts))];
  } catch (e) {
    if (e instanceof ValidationError) return [mascotSays(`${e.message} ลองใหม่อีกครั้งนะ`, 'thinking')];
    throw e;
  }
}

export async function afterMultiSaved(ctx: HandlerContext, saved: Transaction[]): Promise<Message[]> {
  const holder = await ctx.deps.repos.pending.create(ctx.userId, MULTI_SAVED_KIND, { ids: saved.map((t) => t.id) }, 24 * 60);
  const dash = await ctx.deps.finance.dashboard(ctx.userId, ctx.today);
  const messages: Message[] = [
    multiSavedMessage(holder.id, saved, ctx.today, multiTotals(saved), await ctx.deps.personality.comment('saved_expense', holder.id), dash.available.availableSatang),
  ];
  for (const categoryId of new Set(saved.filter((t) => t.type === 'expense').map((t) => t.categoryId))) {
    for (const alert of await ctx.deps.finance.budgetAlertsFor(ctx.userId, ctx.today, categoryId)) {
      messages.push(budgetWarningMessage(alert.status, alert.threshold, await ctx.deps.personality.comment(alert.threshold >= 100 ? 'budget_exceeded' : 'budget_warning', `${alert.status.budget.id}:${alert.threshold}`)));
    }
  }
  return messages.slice(0, 5);
}

/** Send a real push (not a reply) so the user can verify notifications end to end. */
export async function sendTestPush(ctx: HandlerContext): Promise<Message[]> {
  const summary = await showDaySummary(ctx, ctx.today);
  try {
    await ctx.deps.line.push(ctx.userId, [mascotSays('นี่คือแจ้งเตือนทดสอบจากชิกชิก 🔔 ถ้าเห็นข้อความนี้ แปลว่าสรุปรายวันและเตือนบิลจะส่งถึงคุณได้แน่นอน', 'smart'), ...summary]);
    return [mascotSays('ส่งแจ้งเตือนทดสอบแล้ว ✓ สรุปรายวันจะมาตอน 21:00 และเตือนบิลตอน 08:00 นะ', 'happy')];
  } catch (err) {
    const status = (err as { status?: number }).status;
    ctx.deps.log.error('test_push_failed', { status: status ?? null, error: err instanceof Error ? err.message : String(err) });
    const why = status === 429 ? 'โควตาข้อความ push ของ LINE OA เดือนนี้หมดแล้ว (ดูได้ใน LINE OA Manager)' : status === 403 || status === 400 ? 'LINE ไม่ยอมให้ส่ง push ถึงบัญชีนี้ (ลองบล็อกแล้วเพิ่มเพื่อนใหม่)' : 'ส่งไม่สำเร็จ ลองใหม่อีกครั้งนะ';
    return [mascotSays(`ส่งแจ้งเตือนทดสอบไม่ได้: ${why}`, 'worried')];
  }
}

export async function showCategorySpend(ctx: HandlerContext, categoryId: string): Promise<Message[]> {
  const v = await ctx.deps.finance.monthSummary(ctx.userId, ctx.today);
  const cat = getCategory(categoryId);
  const row = [...v.totals.expenseByCategory, ...v.totals.incomeByCategory].find((c) => c.categoryId === categoryId);
  const budget = v.budgets.find((b) => b.budget.categoryId === categoryId);
  const text = row
    ? `รอบนี้ ${cat.emoji} ${cat.labelTh} ${cat.kind === 'income' ? 'ได้รับ' : 'ใช้ไป'} ${formatBaht(row.amountSatang)} (${row.count} รายการ)${budget ? `\nงบ ${formatBaht(budget.budget.limitSatang)} · ใช้ไป ${Math.floor(budget.usedBasisPoints / 100)}%` : ''}`
    : `รอบนี้ยังไม่มีรายการหมวด ${cat.emoji} ${cat.labelTh} เลย`;
  return [mascotSays(text, budget?.level === 'exceeded' ? 'angry' : budget?.level === 'warning' ? 'worried' : 'smart', [pb('รายงานเดือนนี้', 'report_monthly', {}), pb('ภาพรวม', 'dashboard')])];
}

export async function showTodayList(ctx: HandlerContext): Promise<Message[]> {
  const items = await ctx.deps.repos.transactions.listByRange(ctx.userId, ctx.today, ctx.today);
  return [historyMessage([...items].reverse(), 0, false, ctx.today)];
}

/** "แพ็กเกจของฉัน": current plan, trial days left, this month's usage, Plus/Pro cards. */
export async function showPlans(ctx: HandlerContext): Promise<Message[]> {
  const [s, u] = await Promise.all([ctx.deps.plans.status(ctx.userId, ctx.now), ctx.deps.plans.usage(ctx.userId, ctx.today)]);
  await ctx.deps.richMenus.sync(ctx.userId, ctx.now);
  const payable = !!ctx.deps.payments?.availableFor(ctx.userId);
  const earlyBird = payable ? await ctx.deps.payments!.earlyBirdAvailable(ctx.userId) : true;
  return [planStatusMessage(s, u, { payable, earlyBird })];
}

/** "แผนการเงิน" — savings rate + 4-step money ladder. */
export async function showWealthPlan(ctx: HandlerContext): Promise<Message[]> {
  return [wealthPlanMessage(await ctx.deps.wealth.plan(ctx.userId, ctx.today))];
}

/** Camera / photo shortcuts for slips and receipts. */
export function scanPrompt(): Message[] {
  return [
    mascotSays('ส่งรูปสลิปโอนเงิน ใบเสร็จ หรือไฟล์ PDF statement มาได้เลย ชิกชิกอ่านยอด วันที่ และร้านให้เอง 📸', 'smart', [
      { type: 'camera', label: '📷 ถ่ายสลิป/ใบเสร็จ' },
      { type: 'cameraRoll', label: '🖼️ เลือกรูปสลิป' },
      pb('พิมพ์เอง', 'add_expense'),
    ]),
  ];
}

/** "ชวนเพื่อน": the user's code, share button and progress. */
export async function showInvite(ctx: HandlerContext): Promise<Message[]> {
  return [inviteMessage(await ctx.deps.engagement.referralInfo(ctx.userId))];
}

/** Tell the inviter their friend activated (push; failures are logged, never block the reply). */
async function notifyReferrer(ctx: HandlerContext, referrerId: string, until: string | null): Promise<void> {
  if (!until) return; // inviter already hit the reward cap
  await ctx.deps.richMenus.sync(referrerId);
  await ctx.deps.line
    .push(referrerId, [referralRewardMessage('referrer', until)], await retryKeyFor('referral_reward', referrerId, ctx.userId))
    .catch((err) => ctx.deps.log.warn('referral_push_failed', { status: (err as { status?: number }).status ?? 0 }));
}

/** "ถามชิกชิก": built-in topic answer, personalised with the user's own numbers. */
export async function showAdvice(ctx: HandlerContext, topic: AdviceTopic): Promise<Message[]> {
  const [plan, dash, bills] = await Promise.all([
    ctx.deps.wealth.plan(ctx.userId, ctx.today),
    ctx.deps.finance.dashboard(ctx.userId, ctx.today),
    ctx.deps.fixedCosts.totals(ctx.userId, ctx.today),
  ]);
  const top = dash.totals.expenseByCategory[0];
  const facts: AdviceFacts = {
    incomeSatang: dash.totals.incomeSatang,
    expenseSatang: dash.totals.expenseSatang,
    savingSatang: dash.totals.savingSatang,
    savingsRateBp: plan.savingsRateBp,
    avgMonthlyExpenseSatang: plan.avgMonthlyExpenseSatang,
    emergencyTargetSatang: plan.emergencyTargetSatang,
    emergencySavedSatang: plan.emergency?.savedSatang ?? 0,
    topExpense: top ? { label: `${getCategory(top.categoryId).emoji} ${getCategory(top.categoryId).labelTh}`, amountSatang: top.amountSatang } : null,
    billsMonthlySatang: bills.monthlySatang,
    billsCount: bills.activeCount,
  };
  return [adviceMessage(buildAdvice(topic, facts))];
}
