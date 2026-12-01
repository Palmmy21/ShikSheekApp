/**
 * Message-level parser: commands, multi-item entries and extra questions, then the single-item
 * intent parser. Deterministic; nothing here saves anything.
 *
 * Multi-item rules:
 *  - items are split on new lines, commas, " และ " / " กับ "; otherwise each amount closes an item
 *    ("ข้าว 50 กาแฟ 40" → ["ข้าว 50", "กาแฟ 40"]);
 *  - one date phrase in the message applies to every item ("เมื่อวาน ข้าว 50 กาแฟ 40");
 *  - every piece must parse to a labelled transaction, otherwise the whole message is ambiguous.
 */
import type { LocalDate } from '../../domain/dates.ts';
import { CATEGORIES, getCategory, type Category } from '../../domain/entities/categories.ts';
import { TOTAL_BUDGET_CATEGORY } from '../../domain/entities/index.ts';
import { isValidPositiveAmount, type Satang } from '../../domain/money.ts';
import { extractDate } from './dates.ts';
import { parseEdit, type EditIntent } from './edit-parser.ts';
import { matchCategory, parseIntent, type ParseResult, type TransactionProposal } from './intent-parser.ts';
import { extractAmounts, normalizeText, removeSpans } from './normalize.ts';

export const MAX_ITEMS_PER_MESSAGE = 15;

export type MessageParse =
  | ParseResult
  | EditIntent
  | { kind: 'multi'; items: TransactionProposal[] }
  | { kind: 'command'; command: 'delete_last' }
  | { kind: 'command'; command: 'edit_last'; amountSatang: Satang }
  | { kind: 'command'; command: 'set_budget'; categoryId: string; amountSatang: Satang }
  | { kind: 'command'; command: 'auto_record'; on: boolean }
  | { kind: 'command'; command: 'test_push' }
  | { kind: 'command'; command: 'plans' }
  | { kind: 'command'; command: 'my_id' }
  | { kind: 'command'; command: 'wealth_plan' }
  | { kind: 'command'; command: 'scan' }
  | { kind: 'command'; command: 'invite' }
  | { kind: 'command'; command: 'story' }
  | { kind: 'command'; command: 'dreams' }
  | { kind: 'command'; command: 'report' }
  | { kind: 'command'; command: 'learn' }
  | { kind: 'command'; command: 'claim_code'; code: string }
  | { kind: 'command'; command: 'add_category'; categoryKind: 'income' | 'expense'; label: string }
  | { kind: 'command'; command: 'categories' }
  | { kind: 'command'; command: 'edit_last_card' }
  | { kind: 'command'; command: 'advice_menu' }
  | { kind: 'extra_query'; query: 'yesterday_spent' | 'last_month_summary' | 'today_list' }
  | { kind: 'extra_query'; query: 'category_spend'; categoryId: string };

/** Keyword match, then category label match ("ค่าเดินทาง" → transport). */
export function findCategory(text: string, kind?: Category['kind']): Category | null {
  const byKeyword = matchCategory(text, kind);
  if (byKeyword) return byKeyword.category;
  const byLabel = CATEGORIES.filter((c) => (!kind || c.kind === kind) && c.labelTh.split('/').some((l) => l.length >= 3 && text.includes(l.toLowerCase())));
  return byLabel.sort((a, b) => b.labelTh.length - a.labelTh.length)[0] ?? null;
}

const SINGLE_AMOUNT = (text: string): Satang | null => {
  const a = extractAmounts(text);
  return a.length === 1 && isValidPositiveAmount(a[0]!.satang) ? a[0]!.satang : null;
};

function parseCommand(text: string): MessageParse | null {
  if (/^(ลบ|ยกเลิก)\s*(รายการ|อัน)?\s*(ล่าสุด|เมื่อกี้|เมื่อกี๊|ที่แล้ว)$/.test(text)) return { kind: 'command', command: 'delete_last' };
  const edit = /^(แก้|เปลี่ยน)\s*(รายการ|อัน)?\s*(ล่าสุด|เมื่อกี้|เมื่อกี๊)\s*(เป็น)?\s*(.+)$/.exec(text);
  if (edit) {
    const amount = SINGLE_AMOUNT(edit[5]!);
    if (amount !== null) return { kind: 'command', command: 'edit_last', amountSatang: amount };
  }
  // "เพิ่มหมวด กาแฟ", "สร้างหมวดรายรับ ขายของออนไลน์" (the name is taken from the original text below)
  const addCat = /^(?:เพิ่ม|สร้าง|ตั้ง)\s*หมวด(?:หมู่)?\s*(รายรับ|รายจ่าย)?\s*(?:ใหม่)?\s*[:：]?\s*(.+)$/.exec(text);
  if (addCat && !extractAmounts(addCat[2]!).length) {
    return { kind: 'command', command: 'add_category', categoryKind: addCat[1] === 'รายรับ' ? 'income' : 'expense', label: addCat[2]!.trim() };
  }
  if (/^((ดู|จัดการ|แก้|ลบ)?\s*หมวด(หมู่)?(ของฉัน|ทั้งหมด)?|categor(y|ies)|(เพิ่ม|สร้าง)\s*หมวด(หมู่)?(ใหม่)?)$/i.test(text)) return { kind: 'command', command: 'categories' };
  if (/^(แก้|แก้ไข|เปลี่ยน)\s*(รายการ|อัน)?\s*(ล่าสุด|เมื่อกี้|เมื่อกี๊)$/.test(text)) return { kind: 'command', command: 'edit_last_card' };
  if (/^(ถามชิกชิก|ถามชิกชีก|ปรึกษา(เรื่องเงิน)?|ถามเรื่องเงิน|คำแนะนำ(การเงิน)?|ขอคำแนะนำ|โค้ชการเงิน|ที่ปรึกษา(การเงิน)?)$/.test(text)) return { kind: 'command', command: 'advice_menu' };
  const budget = /^ตั้งงบ(ประมาณ)?\s*(.+)$/.exec(text);
  if (budget) {
    const rest = budget[2]!;
    const amount = SINGLE_AMOUNT(rest);
    if (amount !== null) {
      const label = removeSpans(rest, extractAmounts(rest)).replace(/เดือนละ|ต่อเดือน|ค่า/g, ' ').trim();
      const categoryId = /รวม|ทั้งหมด|ทั้งเดือน/.test(label) || !label ? TOTAL_BUDGET_CATEGORY : findCategory(label, 'expense')?.id;
      if (categoryId) return { kind: 'command', command: 'set_budget', categoryId, amountSatang: amount };
    }
  }
  if (/^(เปิด\s*(การ)?\s*จดอัตโนมัติ|จดเลยไม่ต้องถาม|ไม่ต้องยืนยัน|จดทันที)$/.test(text)) return { kind: 'command', command: 'auto_record', on: true };
  if (/^(ปิด\s*(การ)?\s*จดอัตโนมัติ|ถามก่อนจด|ยืนยันก่อนจด)$/.test(text)) return { kind: 'command', command: 'auto_record', on: false };
  if (/^(แพ็[กค]เกจ(ของฉัน)?|แพคเกจ|สมาชิก|อัปเกรด|อัพเกรด|plan|plans|plus|pro|ราคา|ค่าสมาชิก)$/i.test(text)) return { kind: 'command', command: 'plans' };
  if (/^(ไอดีของฉัน|user\s*id|my\s*id)$/i.test(text)) return { kind: 'command', command: 'my_id' };
  if (/^(ชวนเพื่อน|เชิญเพื่อน|แนะนำเพื่อน|บอกต่อ|โค้ดของฉัน|โค้ดชวน|ลิงก์ชวน|รับ\s*plus\s*ฟรี|invite)$/i.test(text)) return { kind: 'command', command: 'invite' };
  if (/^(แผนชีวิต|อนาคต|อนาคตที่อยากมี|ความฝัน|ความฝันของฉัน|ตั้งความฝัน|เป้าหมายชีวิต|dreams?)$/i.test(text)) return { kind: 'command', command: 'dreams' };
  if (/^(ส่งออก\s*(รายงาน|pdf|excel|เอ็กเซล)|(ขอ|ดาวน์โหลด|โหลด|ออก)\s*รายงาน|รายงาน\s*(pdf|excel|รายรับรายจ่าย|ประจำปี|ทั้งปี)|statement)$/i.test(text)) return { kind: 'command', command: 'report' };
  if (/^(ความรู้\s*(การ)?ลงทุน|สอน\s*ลงทุน|เรียน\s*ลงทุน|ห้องเรียน\s*ลงทุน|ลงทุน(เบื้องต้น|มือใหม่)?|ดอกเบี้ยทบต้น|dca)$/i.test(text)) return { kind: 'command', command: 'learn' };
  if (/^(แชร์\s*(ลง)?\s*(สตอรี่|สตอรี|ไอจี|ig|story)|การ์ด\s*(สตอรี่|สตอรี|แชร์)|ลง\s*(สตอรี่|สตอรี|ไอจี|ig)|สตอรี่|สตอรี|สรุปลงไอจี|wrapped|story)$/i.test(text)) return { kind: 'command', command: 'story' };
  const code = /^(?:ใช้\s*)?(?:โค้ด|code|ref)\s*[:：]?\s*([A-Za-z0-9]{6})$/i.exec(text);
  if (code) return { kind: 'command', command: 'claim_code', code: code[1]!.toUpperCase() };
  if (/^(แผนการเงิน|วางแผนการเงิน|เงินเก็บ|เงินออม|ต่อยอด|ต่อยอดเงิน|ออมเงิน|เก็บเงิน|บันไดการเงิน|เงินสำรอง(ฉุกเฉิน)?)$/.test(text)) return { kind: 'command', command: 'wealth_plan' };
  if (/^(สแกน(สลิป|ใบเสร็จ)?|ถ่าย(รูป)?(สลิป|ใบเสร็จ)?|จดจาก(รูป|สลิป|ใบเสร็จ)|ส่งสลิป|ส่งใบเสร็จ)$/.test(text)) return { kind: 'command', command: 'scan' };
  if (/^(ทดสอบ\s*(การ)?\s*แจ้งเตือน|test\s*push|ทดสอบ\s*push)$/.test(text)) return { kind: 'command', command: 'test_push' };
  return null;
}

function parseExtraQuery(text: string): MessageParse | null {
  if (extractAmounts(text).length) return null;
  if (/เมื่อวาน.*(ใช้|จ่าย|หมด).*(เท่า(ไหร่|ไร)|กี่บาท)|^สรุปเมื่อวาน/.test(text)) return { kind: 'extra_query', query: 'yesterday_spent' };
  if (/เดือน(ที่แล้ว|ก่อน).*(ใช้|จ่าย|สรุป|เท่า)|สรุปเดือน(ที่แล้ว|ก่อน)/.test(text)) return { kind: 'extra_query', query: 'last_month_summary' };
  if (/^(รายการ)?วันนี้(จด|มี)?(อะไร)?(ไป)?(บ้าง)?$|วันนี้จดอะไร/.test(text) && !/(เท่า|กี่บาท)/.test(text)) return { kind: 'extra_query', query: 'today_list' };
  if (/(เท่า(ไหร่|ไร)|กี่บาท)/.test(text) && !/(เหลือ|ใช้ได้|คงเหลือ)/.test(text)) {
    const cat = findCategory(text.replace(/เดือนนี้|ใช้ไป|ไปแล้ว|ทั้งหมด/g, ' '));
    if (cat && cat.id !== 'savings') return { kind: 'extra_query', query: 'category_spend', categoryId: cat.id };
  }
  return null;
}

function splitByAmounts(text: string): string[] {
  const amounts = extractAmounts(text);
  if (amounts.length < 2) return [text];
  const pieces: string[] = [];
  let start = 0;
  amounts.forEach((a, i) => {
    const end = i === amounts.length - 1 ? text.length : a.end;
    pieces.push(text.slice(start, end).trim());
    start = end;
  });
  return pieces.filter(Boolean);
}

/** A comma separates items unless it is a thousands separator ("15,000", "1,250.50"). */
const ITEM_COMMA = /(?<!\d),|,(?!\d{3}(?!\d))|，|;/;
const ITEM_SPLIT = /\n|(?<!\d),|,(?!\d{3}(?!\d))|，|;|\s+และ\s+|\s+กับ\s+/;

function splitItems(text: string): string[] | null {
  const byDelimiter = text.split(ITEM_SPLIT).map((s) => s.trim()).filter(Boolean);
  const pieces = byDelimiter.flatMap(splitByAmounts).map((s) => s.trim()).filter(Boolean);
  return pieces.length >= 2 ? pieces : null;
}

export function parseMessage(input: string, today: LocalDate): MessageParse {
  // normalise line by line so newlines survive as item separators
  const text = input.split(/\r?\n/).map(normalizeText).filter(Boolean).join('\n');
  if (!text) return { kind: 'unknown' };

  const command = parseCommand(text);
  if (command) return command;
  const edit = text.includes('\n') ? null : parseEdit(text);
  if (edit) return edit;
  const extra = parseExtraQuery(text);
  if (extra) return extra;

  // multi-item (several lines/amounts)
  const multiline = text.includes('\n') || ITEM_COMMA.test(text);
  if (multiline || extractAmounts(text).length >= 2) {
    const date = extractDate(text, today);
    const body = date ? removeSpans(text, [date]) : text;
    const pieces = splitItems(body);
    if (pieces && pieces.length >= 2) {
      const items: TransactionProposal[] = [];
      for (const piece of pieces.slice(0, MAX_ITEMS_PER_MESSAGE + 1)) {
        const r = parseIntent(piece, today);
        if (r.kind !== 'transaction') return { kind: 'ambiguous', reason: 'multiple_amounts', amounts: extractAmounts(text).map((a) => a.satang) };
        items.push(date ? { ...r, txnDate: r.txnDate === today ? date.date : r.txnDate, dateIsFuture: r.dateIsFuture || date.future } : r);
      }
      if (items.length > MAX_ITEMS_PER_MESSAGE) return { kind: 'ambiguous', reason: 'multiple_amounts' };
      return { kind: 'multi', items };
    }
  }
  return parseIntent(input, today);
}

export { getCategory };
