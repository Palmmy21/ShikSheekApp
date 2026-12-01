import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAppDeps } from '../../src/app.ts';
import { handleWebhookRequest } from '../../src/application/webhook.ts';
import type { AiClient } from '../../src/infrastructure/ai/claude.ts';
import type { FlexMessage, Message } from '../../src/infrastructure/line/messages.ts';
import type { AppDeps, Logger } from '../../src/presentation/line/context.ts';
import { createTestDb, testUserId, type TestDb } from '../helpers/db.ts';
import { validateMessages } from '../helpers/flex-validator.ts';
import { CHANNEL_SECRET, FakeLineClient, postbackEvent, signedBody, textEvent } from '../helpers/line.ts';

let db: TestDb;
let line: FakeLineClient;
let deps: AppDeps;
const U = testUserId(0xed17);
const NOW = new Date('2026-11-18T03:00:00Z');
const silent: Logger = { info: () => {}, warn: () => {}, error: () => {} };

function makeDeps(ai: AiClient | null = null) {
  return createAppDeps(db.sql, { LINE_CHANNEL_ACCESS_TOKEN: 'x'.repeat(30), PUBLIC_ASSET_BASE_URL: 'https://a.example.com/a', DATA_EXPORT_URL: undefined }, { line, ai, clock: () => NOW, log: silent });
}

beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => db.close());
beforeEach(async () => {
  await db.pg.exec('truncate users cascade; truncate webhook_events;');
  line = new FakeLineClient();
  deps = makeDeps();
  await deps.repos.users.ensure(U, 'ปาล์ม');
});

async function send(event: unknown): Promise<Message[]> {
  line.reset();
  const { body, signature } = await signedBody([event]);
  await (await handleWebhookRequest(body, signature, CHANNEL_SECRET, deps)).work;
  const msgs = line.lastReply();
  expect(validateMessages(msgs)).toEqual([]);
  return msgs;
}
const say = (t: string) => send(textEvent(U, t));
const tap = (data: string) => send(postbackEvent(U, data));
const alt = (msgs: Message[]) => msgs.map((m) => (m.type === 'flex' ? (m as FlexMessage).altText : m.type === 'text' ? m.text : '')).join(' | ');
const button = (msgs: Message[], action: string) => {
  const m = new RegExp(`"data":"(a=${action}[^"]*)"`).exec(JSON.stringify(msgs));
  if (!m) throw new Error(`no ${action} in ${alt(msgs)}`);
  return m[1]!;
};

const count = () => deps.repos.transactions.countLive(U);

describe('edit a saved entry from chat', () => {
  it('history row → edit card → change amount, category, note and type', async () => {
    await deps.repos.users.setAutoRecord(U, true);
    let msgs = await say('กินข้าว 65');
    expect(alt(msgs)).toContain('บันทึกรายจ่าย ฿65');
    msgs = await tap(button(msgs, 'txn_edit'));
    expect(alt(msgs)).toContain('แก้ไขรายการ ฿65');

    msgs = await tap(button(msgs, 'te_amount'));
    msgs = await say('1,250');
    expect(alt(msgs)).toContain('แก้ไขรายการ ฿1,250');

    msgs = await tap(button(msgs, 'te_cat'));
    msgs = await tap(button(msgs, 'te_set_cat[^"]*c=transport'));
    expect(JSON.stringify(msgs)).toContain('เดินทาง');

    msgs = await tap(button(msgs, 'te_note'));
    msgs = await say('ค่าแท็กซี่กลับบ้าน');
    expect(JSON.stringify(msgs)).toContain('ค่าแท็กซี่กลับบ้าน');

    const last = (await deps.txns.last(U))!;
    expect(last).toMatchObject({ amountSatang: 125_000, categoryId: 'transport', note: 'ค่าแท็กซี่กลับบ้าน', type: 'expense' });

    msgs = await tap(button(msgs, 'te_type'));
    expect((await deps.txns.last(U))!).toMatchObject({ type: 'income', categoryId: 'other_income' });
  });

  it('"แก้รายการล่าสุด" opens the edit card; history rows open it too', async () => {
    await deps.repos.users.setAutoRecord(U, true);
    await say('กาแฟ 60');
    expect(alt(await say('แก้รายการล่าสุด'))).toContain('แก้ไขรายการ ฿60');
    const hist = await tap('a=txn_history&p=0');
    expect(alt(await tap(button(hist, 'txn_edit')))).toContain('แก้ไขรายการ ฿60');
  });
});

describe('edit a recurring bill + totals', () => {
  async function addBill(text: string) {
    await tap('a=fc_add');
    await tap(button(await say(text), 'fc_create_confirm'));
  }

  it('overview shows the monthly total of all bills', async () => {
    await addBill('ค่าห้อง 6,500 ทุกวันที่ 1');
    await addBill('ยิม 300 ทุกวันจันทร์'); // 300 × 52 / 12 = 1,300
    const msgs = await tap('a=fixed_costs');
    expect(alt(msgs)).toContain('รวมเดือนละ ฿7,800');
    expect(JSON.stringify(msgs)).toContain('ต้องจ่ายใน 30 วัน');
  });

  it('detail → edit → amount, name, remind days, category, next due date', async () => {
    await addBill('ค่าเน็ต 599 ทุกวันที่ 5');
    const fc = (await deps.repos.fixedCosts.list(U))[0]!;
    let msgs = await tap(`a=fc_detail&id=${fc.id}`);
    msgs = await tap(button(msgs, 'fc_edit'));
    expect(alt(msgs)).toContain('แก้ไขบิล ค่าเน็ต');

    await tap(button(msgs, 'fce_amount'));
    msgs = await say('699');
    expect(alt(msgs)).toContain('แก้ยอดเป็น ฿699');
    await tap(button(msgs, 'fce_name'));
    msgs = await say('เน็ตบ้าน AIS');
    msgs = await tap(button(await tap(button(msgs, 'fce_remind')), 'fce_remind[^"]*n=3'));
    msgs = await tap(`a=fce_date&id=${fc.id}&d=2026-11-28`);
    expect(alt(msgs)).toContain('ย้ายบิลครั้งถัดไป');

    const updated = (await deps.repos.fixedCosts.get(U, fc.id))!;
    expect(updated).toMatchObject({ name: 'เน็ตบ้าน AIS', amountSatang: 69_900, remindDaysBefore: 3, anchorDate: '2026-11-28' });
    const next = (await deps.fixedCosts.list(U, '2026-11-18'))[0]!.next!;
    expect(next).toMatchObject({ dueDate: '2026-11-28', amountSatang: 69_900 });
  });
});

describe('own categories', () => {
  it('"เพิ่มหมวด ☕ กาแฟ" creates it, and "กาแฟ 60" then goes into it', async () => {
    let msgs = await say('เพิ่มหมวด ☕ กาแฟ');
    expect(alt(msgs)).toContain('เพิ่มหมวดรายจ่าย ☕ กาแฟ แล้ว');
    msgs = await say('กาแฟ 60');
    const draft = button(msgs, 'txn_confirm');
    expect(JSON.stringify(msgs)).toContain('☕ กาแฟ');
    await tap(draft);
    const t = (await deps.txns.last(U))!;
    expect(t.categoryId).toMatch(/^c_/);
    expect(alt(await say('หมวดของฉัน'))).toContain('หมวดของฉัน');
    expect(alt(await say('เพิ่มหมวด กาแฟ'))).toContain('มีหมวด "กาแฟ" อยู่แล้ว');
  });

  it('"➕ หมวดใหม่" from the category picker creates it and applies it to the draft', async () => {
    let msgs = await say('อะไรสักอย่าง 99');
    msgs = await tap(button(msgs, 'cat_add'));
    msgs = await say('ค่าขนมลูก');
    expect(alt(msgs)).toContain('เพิ่มหมวด 🏷️ ค่าขนมลูก แล้ว');
    await tap(button(msgs, 'txn_confirm'));
    expect((await deps.txns.last(U))!.categoryId).toMatch(/^c_/);
  });

  it('income categories, delete keeps old labels', async () => {
    await say('เพิ่มหมวดรายรับ ขายของออนไลน์');
    const [c] = await deps.repos.categories.list(U);
    expect(c).toMatchObject({ kind: 'income', labelTh: 'ขายของออนไลน์' });
    const pick = await tap('a=add_income');
    expect(JSON.stringify(pick)).toContain('ขายของออนไลน์');
    await tap(`a=cat_delete_confirm&id=${c!.id}`);
    expect((await deps.repos.categories.list(U))[0]!.archived).toBe(true);
  });
});

describe('ถามชิกชิก: money questions', () => {
  it('answers "ทำยังไงให้เงินเพิ่ม" with steps and the user\'s own numbers', async () => {
    await deps.repos.users.setAutoRecord(U, true);
    await say('ได้เงินเดือน 15,000');
    await say('กินข้าว 3,000');
    const msgs = await say('ทำยังไงให้เงินเพิ่ม');
    expect(alt(msgs)).toContain('ชิกชิกตอบ: ทำให้เงินงอกเงย');
    const json = JSON.stringify(msgs);
    expect(json).toContain('รายรับ ฿15,000');
    expect(json).toContain('เก็บก่อนใช้');
    expect(json).toContain('ดอกเบี้ยทบต้น');
    expect(await count()).toBe(2); // nothing recorded from a question
  });

  it('save / debt / budget topics, and entries with amounts are not questions', async () => {
    expect(alt(await say('เก็บเงินไม่อยู่ทำไงดี'))).toContain('เก็บเงินให้อยู่');
    expect(alt(await say('มีหนี้บัตรเครดิตทำไงดี'))).toContain('ปลดหนี้');
    expect(alt(await say('เงินเดือน 15000 ควรแบ่งยังไง'))).toContain('50/30/20');
    expect(alt(await say('ซื้อหุ้น 5000'))).toContain('ยืนยัน');
    expect(alt(await tap('a=advice&t=emergency'))).toContain('เงินสำรองฉุกเฉิน');
  });

  it('other questions go to the AI (education only) when available; otherwise the topic menu', async () => {
    const msgs = await say('ควรซื้อคอนโดหรือเช่าดี?');
    expect(alt(msgs)).toContain('ถามเรื่องเงินได้ทุกเรื่อง');
    deps = makeDeps({ interpret: async () => null, phrase: async () => null, extractDocument: async () => null, advise: async () => '• เทียบค่าเช่ากับค่าผ่อนรวมค่าส่วนกลาง\n• ถ้าจะอยู่ไม่ถึง 5 ปี เช่ามักคุ้มกว่า' });
    expect(alt(await say('ควรซื้อคอนโดหรือเช่าดี?'))).toContain('เช่ามักคุ้มกว่า');
  });
});
