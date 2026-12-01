/**
 * Edit cards: a saved entry, a recurring bill, and the user's own categories.
 * Every value shown comes from the stored records; the cards only offer buttons.
 */
import { addDays, formatThaiShort, type LocalDate } from '../../../domain/dates.ts';
import { categoriesOfKind, getCategory, type Category } from '../../../domain/entities/categories.ts';
import type { FixedCost, Transaction } from '../../../domain/entities/index.ts';
import { formatBaht } from '../../../domain/money.ts';
import { describeRuleThai } from '../../../domain/recurrence.ts';
import { ruleOf } from '../../../application/services/fixed-cost-service.ts';
import type { FlexMessage, Message, PostbackAction } from '../../../infrastructure/line/messages.ts';
import { quickReply, text } from '../../../infrastructure/line/messages.ts';
import { mascotUrl } from '../mascot.ts';
import { datePicker, pb } from './actions.ts';
import { flex } from './common.ts';
import { BRAND, bubble, button, card, hbox, header, row, sep, txt } from './theme.ts';

const TYPE_LABEL = { expense: 'รายจ่าย', income: 'รายรับ', saving: 'เงินออม' } as const;

/**
 * Up to 13 quick replies: the user's own categories first (they made them for a reason), then the
 * built-in ones, then "➕ หมวดใหม่".
 */
export function categoryChoices(kind: 'income' | 'expense', own: readonly Category[], choose: (c: Category) => PostbackAction, add: PostbackAction | null): PostbackAction[] {
  const all = categoriesOfKind(kind, own);
  const mine = all.filter((c) => c.custom);
  const builtIn = all.filter((c) => !c.custom);
  const room = add ? 12 : 13;
  return [...[...mine, ...builtIn].slice(0, room).map(choose), ...(add ? [add] : [])];
}

const catLabel = (c: Category) => `${c.emoji} ${c.labelTh}`;

export function txnEditMessage(t: Transaction, today: LocalDate): FlexMessage {
  const cat = getCategory(t.categoryId);
  const isBill = t.fixedCostOccurrenceId !== null;
  const saving = t.type === 'saving';
  const footer = [
    hbox([
      button(pb('💰 แก้ยอด', 'te_amount', { id: t.id }, { inputOption: 'openKeyboard' }), 'primary', { flex: 1 }),
      ...(saving ? [] : [button(pb('🏷️ หมวด', 'te_cat', { id: t.id }), 'secondary', { flex: 1 })]),
    ], { spacing: 'sm' }),
    hbox([
      button(datePicker('📅 วันที่', 'te_date', { id: t.id }, t.txnDate, addDays(today, -366), addDays(today, 31)), 'secondary', { flex: 1 }),
      button(pb('📝 โน้ต', 'te_note', { id: t.id }, { inputOption: 'openKeyboard' }), 'secondary', { flex: 1 }),
    ], { spacing: 'sm' }),
    ...(isBill || saving
      ? []
      : [button(pb(t.type === 'expense' ? '↔ เปลี่ยนเป็นรายรับ' : '↔ เปลี่ยนเป็นรายจ่าย', 'te_type', { id: t.id, t: t.type === 'expense' ? 'income' : 'expense' }), 'secondary')]),
    button(pb('🗑️ ลบรายการนี้', 'txn_delete', { id: t.id }), 'link'),
  ];
  return flex(
    `แก้ไขรายการ ${formatBaht(t.amountSatang)}`,
    bubble({
      header: header('แก้ไขรายการ', t.note ?? cat.labelTh, mascotUrl('smart')),
      body: [
        card([
          txt(TYPE_LABEL[t.type], { size: 'xs', color: BRAND.muted }),
          txt(`${t.type === 'income' ? '+' : ''}${formatBaht(t.amountSatang)}`, { size: 'xxl', weight: 'bold', color: t.type === 'income' ? BRAND.green : BRAND.brown }),
          sep({ margin: 'md' }),
          row('หมวด', catLabel(cat)),
          row('วันที่', formatThaiShort(t.txnDate, true)),
          row('โน้ต', t.note ?? '-'),
        ]),
        ...(isBill ? [txt('รายการนี้คือการจ่ายบิล แก้ยอด/วันที่/หมวดได้ แต่ยังต้องเป็นรายจ่าย', { size: 'xxs', color: BRAND.muted })] : []),
        ...(saving ? [txt('รายการออมแก้ได้แค่ยอด วันที่ และโน้ต', { size: 'xxs', color: BRAND.muted })] : []),
      ],
      footer,
    }),
  );
}

export function txnCategoryPicker(t: Transaction, own: readonly Category[]): Message {
  const kind = t.type === 'income' ? 'income' : 'expense';
  return text(
    'เปลี่ยนเป็นหมวดไหนดี? 👇',
    quickReply(categoryChoices(kind, own, (c) => pb(catLabel(c), 'te_set_cat', { id: t.id, c: c.id }, { displayText: catLabel(c) }), pb('➕ หมวดใหม่', 'cat_add', { t: kind, x: t.id }, { inputOption: 'openKeyboard' }))),
  );
}

export function fixedCostEditMessage(fc: FixedCost, nextDue: LocalDate | null, today: LocalDate): FlexMessage {
  const cat = getCategory(fc.categoryId);
  return flex(
    `แก้ไขบิล ${fc.name}`,
    bubble({
      header: header('แก้ไขบิล', fc.name, mascotUrl('planning'), { subtitle: describeRuleThai(ruleOf(fc)) }),
      body: [
        card([
          txt('ยอดต่องวด', { size: 'xs', color: BRAND.muted }),
          txt(formatBaht(fc.amountSatang), { size: 'xxl', weight: 'bold' }),
          sep({ margin: 'md' }),
          row('หมวด', catLabel(cat)),
          row('ครั้งถัดไป', nextDue ? formatThaiShort(nextDue, true) : '-'),
          row('เตือนล่วงหน้า', fc.remindDaysBefore ? `${fc.remindDaysBefore} วัน` : 'วันที่ครบกำหนด'),
        ]),
        txt('แก้ยอดแล้วจะใช้กับงวดที่ยังไม่จ่ายทั้งหมด งวดที่จ่ายแล้วไม่เปลี่ยน', { size: 'xxs', color: BRAND.muted }),
      ],
      footer: [
        hbox([
          button(pb('💰 แก้ยอด', 'fce_amount', { id: fc.id }, { inputOption: 'openKeyboard' }), 'primary', { flex: 1 }),
          button(pb('✏️ แก้ชื่อ', 'fce_name', { id: fc.id }, { inputOption: 'openKeyboard' }), 'secondary', { flex: 1 }),
        ], { spacing: 'sm' }),
        hbox([
          button(datePicker('📅 วันที่จ่าย', 'fce_date', { id: fc.id }, nextDue && nextDue >= today ? nextDue : today, today, addDays(today, 366)), 'secondary', { flex: 1 }),
          button(pb('🏷️ หมวด', 'fce_cat', { id: fc.id }), 'secondary', { flex: 1 }),
        ], { spacing: 'sm' }),
        button(pb('🔔 เตือนล่วงหน้า', 'fce_remind', { id: fc.id }), 'secondary'),
        button(pb('← กลับไปที่บิล', 'fc_detail', { id: fc.id }), 'link'),
      ],
    }),
  );
}

export function fixedCostCategoryPicker(fc: FixedCost, own: readonly Category[]): Message {
  return text(
    `"${fc.name}" อยู่หมวดไหนดี? 👇`,
    quickReply(categoryChoices('expense', own, (c) => pb(catLabel(c), 'fce_set_cat', { id: fc.id, c: c.id }, { displayText: catLabel(c) }), pb('➕ หมวดใหม่', 'cat_add', { t: 'expense' }, { inputOption: 'openKeyboard' }))),
  );
}

export function fixedCostRemindPicker(fc: FixedCost): Message {
  const opts: Array<[string, number]> = [['วันที่ครบกำหนด', 0], ['ก่อน 1 วัน', 1], ['ก่อน 2 วัน', 2], ['ก่อน 3 วัน', 3], ['ก่อน 5 วัน', 5], ['ก่อน 7 วัน', 7]];
  return text(`ให้เตือน "${fc.name}" เมื่อไหร่ดี? 🔔`, quickReply(opts.map(([label, n]) => pb(label, 'fce_remind', { id: fc.id, n }, { displayText: `เตือน${label}` }))));
}

export function categoryNamePrompt(kind: 'income' | 'expense'): Message {
  return text(
    `พิมพ์ชื่อหมวด${kind === 'income' ? 'รายรับ' : 'รายจ่าย'}ใหม่มาได้เลย ✍️\nเช่น ${kind === 'income' ? '"ขายของออนไลน์" หรือ "ค่าเช่าห้อง"' : '"กาแฟ" "ค่าขนมลูก" หรือ "ผ่อนไอโฟน"'}\n(ใส่อีโมจินำหน้าได้ เช่น "☕ กาแฟ")`,
    quickReply([pb('ยกเลิก', 'cancel_flow', {}, { displayText: 'ยกเลิก' })]),
  );
}

export function categoriesManageMessage(own: readonly Category[]): FlexMessage {
  const live = own.filter((c) => !c.archived);
  const rows = live.slice(0, 15).map((c) =>
    hbox([
      txt(catLabel(c), { size: 'sm', weight: 'bold', flex: 6, wrap: true }),
      txt(c.kind === 'income' ? 'รายรับ' : 'รายจ่าย', { size: 'xxs', color: c.kind === 'income' ? BRAND.green : BRAND.muted, flex: 3, align: 'end', gravity: 'center' }),
    ], { action: pb('ลบ', 'cat_delete', { id: c.id }), paddingTop: '6px', paddingBottom: '6px', spacing: 'sm' }),
  );
  return flex(
    'หมวดของฉัน',
    bubble({
      header: header('หมวดหมู่', live.length ? `หมวดของฉัน ${live.length} หมวด` : 'ยังไม่มีหมวดของตัวเอง', mascotUrl('planning')),
      body: live.length
        ? [card(rows, { spacing: 'none' }), txt('แตะที่หมวดเพื่อลบ · รายการเก่ายังอยู่ครบ', { size: 'xxs', color: BRAND.muted, align: 'center' })]
        : [txt('เพิ่มหมวดที่ใช้บ่อยของตัวเองได้ เช่น "กาแฟ" "ค่าขนมลูก" "ขายของออนไลน์" แล้วเลือกใช้ตอนจดได้เลย หรือพิมพ์ชื่อหมวดในข้อความ เช่น "กาแฟ 60"')],
      footer: [
        button(pb('➕ เพิ่มหมวดรายจ่าย', 'cat_add', { t: 'expense' }, { inputOption: 'openKeyboard' })),
        button(pb('➕ เพิ่มหมวดรายรับ', 'cat_add', { t: 'income' }, { inputOption: 'openKeyboard' }), 'secondary'),
      ],
    }),
  );
}

export function confirmDeleteCategoryMessage(c: Category): Message {
  return text(
    `ลบหมวด "${c.emoji} ${c.labelTh}" ใช่ไหม?\nรายการที่จดไว้แล้วยังอยู่และยังแสดงชื่อหมวดเดิม แค่จะไม่มีให้เลือกอีก`,
    quickReply([pb('🗑️ ลบเลย', 'cat_delete_confirm', { id: c.id }, { displayText: 'ลบหมวดนี้' }), pb('ไม่ลบ', 'cancel_flow', {}, { displayText: 'ไม่ลบ' })]),
  );
}
