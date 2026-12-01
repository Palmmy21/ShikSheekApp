import { describe, expect, it } from 'vitest';
import { parseMessage } from '../../src/application/parser/message-parser.ts';

const TODAY = '2026-11-18';

describe('multi-item messages', () => {
  it('splits by amounts: "ข้าว 50 กาแฟ 40"', () => {
    const r = parseMessage('ข้าว 50 กาแฟ 40', TODAY);
    expect(r.kind).toBe('multi');
    if (r.kind !== 'multi') return;
    expect(r.items.map((i) => [i.amountSatang, i.categoryId])).toEqual([[5_000, 'food'], [4_000, 'food']]);
  });

  it('splits by lines and commas, mixing income and expense', () => {
    const r = parseMessage('ได้เงินเดือน 25000\nเติมน้ำมัน 500, ค่าเน็ต 599', TODAY);
    expect(r.kind === 'multi' && r.items.map((i) => [i.type, i.amountSatang, i.categoryId])).toEqual([
      ['income', 2_500_000, 'salary'],
      ['expense', 50_000, 'transport'],
      ['expense', 59_900, 'bills'],
    ]);
  });

  it('one date phrase applies to every item', () => {
    const r = parseMessage('เมื่อวาน ข้าว 50 กาแฟ 40', TODAY);
    expect(r.kind === 'multi' && r.items.map((i) => i.txnDate)).toEqual(['2026-11-17', '2026-11-17']);
  });

  it('splits on "และ" / "กับ"', () => {
    const r = parseMessage('ข้าวมันไก่ 55 กับ ชาไข่มุก 45', TODAY);
    expect(r.kind === 'multi' && r.items.length).toBe(2);
  });

  it('pieces without a label stay ambiguous (never guessed)', () => {
    expect(parseMessage('50 40', TODAY).kind).toBe('ambiguous');
    expect(parseMessage('ข้าว 50 40', TODAY).kind).toBe('ambiguous');
  });

  it('single item still goes through the normal parser', () => {
    expect(parseMessage('กินข้าว 65', TODAY)).toMatchObject({ kind: 'transaction', amountSatang: 6_500 });
  });
});

describe('commands', () => {
  it.each([
    ['ลบรายการล่าสุด', { command: 'delete_last' }],
    ['ยกเลิกเมื่อกี้', { command: 'delete_last' }],
    ['แก้ล่าสุดเป็น 80', { command: 'edit_last', amountSatang: 8_000 }],
    ['ตั้งงบอาหาร 6000', { command: 'set_budget', categoryId: 'food', amountSatang: 600_000 }],
    ['ตั้งงบรวม 20000', { command: 'set_budget', categoryId: 'total', amountSatang: 2_000_000 }],
    ['ตั้งงบค่าเดินทาง เดือนละ 3000', { command: 'set_budget', categoryId: 'transport', amountSatang: 300_000 }],
    ['เปิดจดอัตโนมัติ', { command: 'auto_record', on: true }],
    ['ปิดจดอัตโนมัติ', { command: 'auto_record', on: false }],
    ['ทดสอบแจ้งเตือน', { command: 'test_push' }],
  ])('%s', (text, expected) => {
    expect(parseMessage(text, TODAY)).toMatchObject({ kind: 'command', ...expected });
  });
});

describe('extra questions', () => {
  it.each([
    ['เมื่อวานใช้ไปเท่าไหร่', { query: 'yesterday_spent' }],
    ['เดือนที่แล้วใช้ไปเท่าไหร่', { query: 'last_month_summary' }],
    ['วันนี้จดอะไรไปบ้าง', { query: 'today_list' }],
    ['ค่าอาหารเดือนนี้เท่าไหร่', { query: 'category_spend', categoryId: 'food' }],
    ['เดือนนี้ค่าเดินทางเท่าไหร่', { query: 'category_spend', categoryId: 'transport' }],
  ])('%s', (text, expected) => {
    expect(parseMessage(text, TODAY)).toMatchObject({ kind: 'extra_query', ...expected });
  });

  it('existing questions keep working', () => {
    expect(parseMessage('เดือนนี้เหลือเงินเท่าไหร่', TODAY)).toMatchObject({ kind: 'query', intent: 'available' });
    expect(parseMessage('วันนี้ใช้ไปเท่าไหร่', TODAY)).toMatchObject({ kind: 'query', intent: 'today_spent' });
  });
});

describe('thousands separators and gift income', () => {
  const one = (t: string) => {
    const r = parseMessage(t, TODAY);
    return r.kind === 'transaction' ? [r.type, r.amountSatang, r.categoryId] : r.kind;
  };
  it('reads "15,000" as one amount, not two items', () => {
    expect(one('ได้เงินเดือน 15,000')).toEqual(['income', 1_500_000, 'salary']);
    expect(one('เงินเดือนออก 15,000 บาท')).toEqual(['income', 1_500_000, 'salary']);
    expect(one('ค่าห้อง 6,500')).toEqual(['expense', 650_000, 'bills']);
    expect(one('ขายของได้ 3,200.50')).toEqual(['income', 320_050, 'freelance']);
  });
  it('still splits items on a real comma', () => {
    const r = parseMessage('ข้าว 1,250 กาแฟ 60', TODAY);
    expect(r.kind === 'multi' && r.items.map((i) => i.amountSatang)).toEqual([125_000, 6_000]);
    const c = parseMessage('ข้าว 50, กาแฟ 40', TODAY);
    expect(c.kind === 'multi' && c.items.length).toBe(2);
  });
  it('someone giving the user money is income', () => {
    expect(one('เมียให้ 500')).toEqual(['income', 50_000, 'gift_income']);
    expect(one('เมียให้เงิน 1,000')).toEqual(['income', 100_000, 'gift_income']);
    expect(one('แฟนให้ 300')).toEqual(['income', 30_000, 'gift_income']);
    expect(one('แม่โอนมา 3000')).toEqual(['income', 300_000, 'gift_income']);
    expect(one('ได้ค่าขนมจากพ่อ 200')).toEqual(['income', 20_000, 'gift_income']);
  });
  it('giving money to someone stays an expense', () => {
    expect(one('ให้แม่ 500')).toEqual(['expense', 50_000, 'family']);
    expect(one('ส่งเงินให้ที่บ้าน 5,000')).toEqual(['expense', 500_000, 'family']);
    expect(one('อาหารให้หมา 100')).toEqual(['expense', 10_000, 'food']);
  });
});
