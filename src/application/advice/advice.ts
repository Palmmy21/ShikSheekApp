/**
 * "ถามชิกชิก" — money questions answered with real, practical steps plus the user's OWN numbers.
 *
 * Rules (decision 16): education only. General principles, worked examples with clearly assumed
 * rates, and the user's own figures. No product/fund/stock picks and no personalised allocation.
 * Every number shown is computed here from domain helpers; nothing comes from an AI.
 */
import { futureValue } from '../../domain/calculations/dreams.ts';
import { formatBaht, type Satang } from '../../domain/money.ts';

export const ADVICE_TOPICS = ['grow', 'earn_more', 'save_more', 'debt', 'emergency', 'invest', 'tax', 'budget'] as const;
export type AdviceTopic = (typeof ADVICE_TOPICS)[number];

export const ADVICE_LABEL: Record<AdviceTopic, string> = {
  grow: '💹 ทำเงินให้งอกเงย',
  earn_more: '💼 หารายได้เพิ่ม',
  save_more: '🐷 เก็บเงินให้อยู่',
  debt: '💳 ปลดหนี้',
  emergency: '🛟 เงินสำรองฉุกเฉิน',
  invest: '📈 เริ่มลงทุน',
  tax: '🧾 ลดหย่อนภาษี',
  budget: '🧮 จัดงบ 50/30/20',
};

// asking / wanting markers: without one of these a message is an entry or a command, not a question
const ASKING = /(ยังไง|ยังงัย|ไง|อย่างไร|ทำไง|ทำยังไง|ไหม|มั้ย|ม้าย|หรือเปล่า|รึเปล่า|อะไรดี|ไหนดี|แบบไหน|เท่าไหร่ดี|ควร|ดีไหม|ดีมั้ย|\?|？|สอน|แนะนำ|ขอวิธี|วิธี|เคล็ดลับ|ทิป|tips?|อยาก|ช่วยด้วย|ช่วยหน่อย|ทำไงดี|งง|ไม่รู้จะ|ไม่เคย|มือใหม่|เริ่มต้น)/i;

const TOPIC_RULES: Array<[AdviceTopic, RegExp]> = [
  ['debt', /(หนี้|ปลดหนี้|ผ่อนไม่ไหว|บัตรเครดิต|บัตรกดเงินสด|ดอกเบี้ยบัตร|จ่ายขั้นต่ำ|รีไฟแนนซ์|refinance|กู้)/],
  ['tax', /(ภาษี|ลดหย่อน|ssf|rmf|thai\s*esg|ยื่นภาษี|tax)/i],
  ['emergency', /(เงินสำรอง|ฉุกเฉิน|สำรองฉุกเฉิน|emergency)/i],
  ['invest', /(ลงทุน|หุ้น|กองทุน|คริปโต|crypto|ทองคำ|ซื้อทอง|พันธบัตร|dca|ดอกเบี้ยทบต้น|index\s*fund|etf)/i],
  ['earn_more', /(รายได้เพิ่ม|หารายได้|หาเงินเพิ่ม|หาเงินเสริม|งานเสริม|อาชีพเสริม|รายได้เสริม|ขึ้นเงินเดือน|ขอขึ้นเงินเดือน|ทำงานพิเศษ|side\s*hustle|หาเงิน(ยังไง|ได้|เพิ่ม))/i],
  ['budget', /(จัดงบ|วางงบ|แบ่งเงิน|ควรแบ่ง|แบ่ง(ยังไง|อย่างไร|สัดส่วน)|50\s*\/?\s*30\s*\/?\s*20|วางแผนการใช้เงิน|ใช้เงินยังไง|บริหารเงิน|จัดการเงิน|วางแผนการเงิน)/],
  ['save_more', /(เก็บเงิน|ออมเงิน|ประหยัด|เก็บเงินไม่อยู่|เงินไม่พอใช้|ไม่พอใช้|ใช้เงินเก่ง|เงินหมดเร็ว|เงินหมดไว|ชักหน้าไม่ถึงหลัง|ลดรายจ่าย|ค่าใช้จ่ายเยอะ|ออมยังไง)/],
  ['grow', /(เงินงอก|งอกเงย|เงินเพิ่ม|เงินต่อเงิน|ทำเงิน|ให้เงินทำงาน|รวย|มีเงินเยอะ|มีเงินล้าน|เงินล้าน|เศรษฐี|อิสรภาพทางการเงิน|เกษียณ|ต่อยอดเงิน|เพิ่มเงิน|เงินโต)/],
];

// with an amount in the text it is probably an entry ("เก็บเงิน 500 เข้าเป้าไหนดี"); only clear questions count
const STRONG_ASKING = /(ยังไง|ยังงัย|อย่างไร|ทำไง|ทำยังไง|ควร|ไหม|มั้ย|ม้าย|เท่าไหร่ดี|เท่าไรดี|\?|？|สอน|แนะนำ|ขอวิธี|วิธี)/;
const HAS_NUMBER = /\d/;

/** A clear question/request (used for the free-form AI fallback). */
export function looksLikeQuestion(normalizedText: string): boolean {
  const t = normalizedText;
  return t.length >= 4 && t.length <= 300 && STRONG_ASKING.test(t);
}

/** Topic of a money question, or null when the text is not one (entries, commands, small talk). */
export function matchAdviceTopic(normalizedText: string): AdviceTopic | null {
  const t = normalizedText;
  if (t.length < 4 || t.length > 300) return null;
  if (!(HAS_NUMBER.test(t) ? STRONG_ASKING : ASKING).test(t)) return null;
  for (const [topic, re] of TOPIC_RULES) if (re.test(t)) return topic;
  return null;
}

/** The user's own numbers for this budget period (all optional: new users have none). */
export interface AdviceFacts {
  incomeSatang: Satang;
  expenseSatang: Satang;
  savingSatang: Satang;
  /** basis points, null without income */
  savingsRateBp: number | null;
  avgMonthlyExpenseSatang: Satang | null;
  emergencyTargetSatang: Satang | null;
  emergencySavedSatang: Satang;
  topExpense: { label: string; amountSatang: Satang } | null;
  billsMonthlySatang: Satang;
  billsCount: number;
}

export interface Advice {
  topic: AdviceTopic;
  title: string;
  intro: string;
  /** what applies to THIS user, from their numbers */
  personal: string[];
  /** concrete steps */
  steps: string[];
  /** worked example (assumed rates are labelled) */
  example: string | null;
  disclaimer: string | null;
}

const b = (s: Satang) => formatBaht(s);
const pct = (part: Satang, whole: Satang) => (whole > 0 ? Math.floor((part * 100) / whole) : 0);
/** round to a "nice" amount for examples (nearest ฿100, at least ฿100) */
const nice = (s: Satang) => Math.max(10_000, Math.round(s / 10_000) * 10_000);

function compoundExample(monthly: Satang, years: number, rateBp: number): string {
  const deposited = monthly * 12 * years;
  const fv = futureValue(0, monthly, rateBp, years * 12);
  return `ตัวอย่าง: ออมเดือนละ ${b(monthly)} นาน ${years} ปี = ฝากเอง ${b(deposited)} ถ้าได้ผลตอบแทนเฉลี่ย ${rateBp / 100}% ต่อปี (สมมติ) จะกลายเป็นประมาณ ${b(fv)} — ส่วนที่งอกขึ้น ${b(fv - deposited)} มาจากดอกเบี้ยทบต้นล้วนๆ`;
}

function personalBasics(f: AdviceFacts): string[] {
  const out: string[] = [];
  if (f.incomeSatang > 0) {
    out.push(`รอบนี้รายรับ ${b(f.incomeSatang)} · ใช้ไป ${b(f.expenseSatang)} (${pct(f.expenseSatang, f.incomeSatang)}%) · ออม ${b(f.savingSatang)} (${pct(f.savingSatang, f.incomeSatang)}%)`);
  } else if (f.expenseSatang > 0) {
    out.push(`รอบนี้ใช้ไป ${b(f.expenseSatang)} แต่ยังไม่ได้จดรายรับ — จดเงินเดือนด้วย ชิกชิกจะคำนวณให้ได้แม่นขึ้น`);
  }
  return out;
}

export function buildAdvice(topic: AdviceTopic, f: AdviceFacts): Advice {
  const hasIncome = f.incomeSatang > 0;
  const monthlyExpense = f.avgMonthlyExpenseSatang ?? (f.expenseSatang > 0 ? f.expenseSatang : null);
  switch (topic) {
    case 'grow': {
      const personal = personalBasics(f);
      const twentyPct = hasIncome ? nice(Math.floor(f.incomeSatang / 5)) : 300_000;
      if (f.emergencyTargetSatang && f.emergencySavedSatang < f.emergencyTargetSatang) {
        personal.push(`เงินสำรองฉุกเฉินมี ${b(f.emergencySavedSatang)} จากเป้า ${b(f.emergencyTargetSatang)} → เติมก้อนนี้ให้เต็มก่อนเอาเงินไปเสี่ยง`);
      }
      if (hasIncome && (f.savingsRateBp ?? 0) < 1000) personal.push(`ตอนนี้ออมได้ต่ำกว่า 10% ของรายได้ เริ่มจาก "เก็บก่อนใช้" ${b(nice(Math.floor(f.incomeSatang / 10)))} ทันทีที่เงินเดือนเข้า`);
      return {
        topic,
        title: 'ทำให้เงินงอกเงย',
        intro: 'เงินจะงอกได้ต้องมี 3 อย่าง: มีเงินเหลือให้เก็บทุกเดือน, ไม่มีหนี้ดอกแพงกินดอกผล, และให้เวลากับดอกเบี้ยทบต้น เรียงลำดับแบบนี้ได้ผลที่สุด',
        personal,
        steps: [
          'เก็บก่อนใช้: ตั้งโอนอัตโนมัติ 10–20% ไปอีกบัญชีวันที่เงินเดือนเข้า เหลือเท่าไหร่ค่อยใช้',
          `สร้างเงินสำรองฉุกเฉิน 3–6 เดือนของค่าใช้จ่าย${monthlyExpense ? ` (ของคุณประมาณ ${b(monthlyExpense * 3)}–${b(monthlyExpense * 6)})` : ''} ไว้ในบัญชีออมทรัพย์ดอกเบี้ยสูงหรือกองทุนตลาดเงิน ถอนได้เร็ว`,
          'ปิดหนี้ดอกแพงก่อนลงทุน — บัตรเครดิตดอกถึง 16% บัตรกดเงินสด/สินเชื่อบุคคลถึง 25% ต่อปี การปิดหนี้คือ "ผลตอบแทน" ที่แน่นอนที่สุด',
          'เงินที่ไม่ได้ใช้เกิน 5 ปี: ลงทุนแบบกระจายความเสี่ยง ค่าธรรมเนียมต่ำ (เช่น กองทุนดัชนี) และใส่เท่าๆ กันทุกเดือน (DCA) ไม่ต้องจับจังหวะตลาด',
          'ใช้สิทธิ์ภาษีให้คุ้ม: กองทุนสำรองเลี้ยงชีพ/SSF/RMF/Thai ESG ช่วยลดภาษีไปพร้อมกับออมระยะยาว',
          'เพิ่มรายได้: ทักษะใหม่ งานเสริม หรือขอขึ้นเงินเดือน — การหารายได้เพิ่ม 10% มักง่ายกว่าหาผลตอบแทนเพิ่ม 10%',
        ],
        example: compoundExample(twentyPct, 20, 500),
        disclaimer: 'ข้อมูลเพื่อการเรียนรู้ ไม่ใช่คำแนะนำการลงทุนเฉพาะบุคคล ผลตอบแทนในอดีตไม่รับประกันอนาคต การลงทุนมีความเสี่ยง',
      };
    }
    case 'earn_more': {
      const personal = personalBasics(f);
      if (hasIncome && f.expenseSatang > f.incomeSatang) personal.push(`รอบนี้ใช้มากกว่าได้ ${b(f.expenseSatang - f.incomeSatang)} → รายได้เสริมเดือนละเท่านี้จะทำให้กลับมาบวก`);
      return {
        topic,
        title: 'หารายได้เพิ่ม',
        intro: 'รายได้เพิ่มที่ยั่งยืนมาจาก "ทักษะ × เวลา × ช่องทางขาย" เลือกสิ่งที่ทำได้ดีอยู่แล้วก่อน ลงทุนน้อย เริ่มได้เร็ว',
        personal,
        steps: [
          'ขายทักษะที่มีอยู่: ออกแบบ แปลภาษา ตัดต่อ สอนพิเศษ ทำบัญชี เขียนคอนเทนต์ — รับงานผ่านแพลตฟอร์มฟรีแลนซ์หรือเพจ/กลุ่ม Facebook',
          'ขายของที่ไม่ใช้แล้วในบ้าน ได้เงินก้อนแรกไว้ตั้งต้นทันที',
          'งานเสริมตามเวลาว่าง: ไรเดอร์ ขายของออนไลน์ รับจ้างเล็กๆ ในละแวก คิดเป็น "ได้ต่อชั่วโมง" หลังหักค่าน้ำมัน/ค่าส่ง ก่อนตัดสินใจ',
          'ขอขึ้นเงินเดือน: รวบรวมผลงานเป็นตัวเลข เทียบเงินเดือนตลาดของตำแหน่งเดียวกัน แล้วนัดคุยช่วงประเมินผล',
          'ลงทุนในตัวเอง: คอร์สสั้นที่ต่อยอดงานเดิมได้ทันที มักคุ้มกว่าคอร์สยาวที่ยังไม่รู้จะใช้ทำอะไร',
          'ระวัง! งานที่ต้องจ่ายเงินก่อน "รวยเร็ว" หรือชวนคนต่อ (แชร์ลูกโซ่) — ถ้าผลตอบแทนดีเกินจริง มักเป็นกลโกง',
        ],
        example: hasIncome ? `ถ้าหารายได้เสริมได้เดือนละ ${b(nice(Math.floor(f.incomeSatang / 10)))} (10% ของรายรับรอบนี้) แล้วเก็บทั้งหมด 1 ปีจะมีเงินเพิ่ม ${b(nice(Math.floor(f.incomeSatang / 10)) * 12)}` : null,
        disclaimer: null,
      };
    }
    case 'save_more': {
      const personal = personalBasics(f);
      if (f.topExpense) {
        const cut = Math.floor(f.topExpense.amountSatang / 5);
        personal.push(`หมวดที่ใช้เยอะสุดคือ ${f.topExpense.label} ${b(f.topExpense.amountSatang)} → ลดลง 20% เก็บได้อีก ${b(cut)} ต่อเดือน (${b(cut * 12)} ต่อปี)`);
      }
      if (f.billsCount) personal.push(`ค่าใช้จ่ายประจำรวมเดือนละ ${b(f.billsMonthlySatang)} (${f.billsCount} รายการ) → ไล่ดูว่ามีแอป/สมาชิกที่ไม่ได้ใช้ไหม ยกเลิกได้ = ประหยัดทุกเดือนแบบไม่ต้องอด`);
      return {
        topic,
        title: 'เก็บเงินให้อยู่',
        intro: 'เคล็ดลับไม่ใช่ใจแข็ง แต่คือ "ทำให้การเก็บเกิดขึ้นเองอัตโนมัติ" และ "ทำให้การใช้เงินต้องคิดก่อน"',
        personal,
        steps: [
          'เก็บก่อนใช้: โอนเงินออมไปอีกบัญชีวันที่เงินเข้า (เริ่ม 10% ก็ได้) แยกบัญชีที่ไม่มีบัตร ATM/ไม่ผูกแอป',
          'ตั้งงบรายหมวดในชิกชิก แล้วดูยอด "ใช้ได้อีกวันละ" ทุกเช้า ใช้เกินวันนี้ = พรุ่งนี้ลด',
          'กฎ 24 ชั่วโมง: ของที่ไม่จำเป็นเกิน 500 บาท ใส่ตะกร้าไว้ก่อน 1 วัน ส่วนใหญ่จะไม่อยากได้แล้ว',
          'ปิดการแจ้งเตือนแอปช้อปปิ้งและลบบัตรที่ผูกไว้ ลดการซื้อแบบกดเพลิน',
          'จดทุกบาท 30 วัน — แค่เห็นตัวเลขจริง คนส่วนใหญ่ใช้ลดลง 10–20% เอง',
          'ตั้งเป้าที่มีความหมาย (เที่ยว ดาวน์บ้าน เงินสำรอง) แล้วตั้งชื่อในชิกชิก จะเก็บได้นานกว่า "เก็บไปเรื่อยๆ"',
        ],
        example: hasIncome ? compoundExample(nice(Math.floor(f.incomeSatang / 10)), 10, 200) : compoundExample(100_000, 10, 200),
        disclaimer: null,
      };
    }
    case 'debt': {
      const personal = personalBasics(f);
      if (hasIncome) personal.push(`ภาระผ่อนต่อเดือนไม่ควรเกิน 1/3 ของรายได้ = ไม่เกิน ${b(Math.floor(f.incomeSatang / 3))} สำหรับรายรับรอบนี้`);
      return {
        topic,
        title: 'ปลดหนี้ให้เร็วขึ้น',
        intro: 'หนี้ดอกแพงคือรูรั่วใหญ่ที่สุดของกระเป๋าเงิน จ่ายแค่ขั้นต่ำบัตรเครดิต เงินต้นแทบไม่ลด',
        personal,
        steps: [
          'ลิสต์หนี้ทุกก้อน: ยอดคงเหลือ ดอกเบี้ยต่อปี ค่างวดขั้นต่ำ (จดเป็นค่าใช้จ่ายประจำในชิกชิกได้ จะเตือนก่อนครบกำหนด)',
          'จ่ายขั้นต่ำทุกก้อนให้ตรงเวลา (กันค่าปรับ/เครดิตเสีย) แล้วเงินที่เหลือทุ่มให้ก้อนดอกแพงสุดก่อน (Avalanche) หรือก้อนเล็กสุดก่อนเพื่อกำลังใจ (Snowball)',
          'หยุดสร้างหนี้ใหม่ระหว่างปลดหนี้ — เก็บบัตรไว้บ้าน ใช้เดบิต/เงินสด',
          'ติดต่อธนาคารขอปรับโครงสร้างหนี้ ลดดอกหรือยืดงวด หรือรวมหนี้ (Refinance) ไปที่ดอกต่ำกว่า',
          'ถ้าเป็นหนี้เสีย/ผ่อนไม่ไหวหลายเจ้า ลองโครงการ "คลินิกแก้หนี้" ของ SAM ร่วมกับแบงก์ชาติ',
          'ได้เงินก้อน (โบนัส ภาษีคืน) แบ่งอย่างน้อยครึ่งหนึ่งไปโปะหนี้ดอกแพง',
        ],
        example: 'ตัวอย่าง: หนี้บัตร ฿50,000 ดอก 16% ต่อปี ดอกเบี้ยเดือนแรกราว ฿670 ถ้าจ่ายแค่ขั้นต่ำ 5% จะใช้เวลาหลายปีกว่าจะหมด แต่ถ้าจ่ายเดือนละ ฿5,000 จะหมดในราว 11 เดือน',
        disclaimer: null,
      };
    }
    case 'emergency': {
      const personal: string[] = [];
      if (f.emergencyTargetSatang) {
        personal.push(`ค่าใช้จ่ายเฉลี่ยของคุณเดือนละประมาณ ${b(monthlyExpense ?? 0)} → เงินสำรอง 3 เดือน = ${b(f.emergencyTargetSatang)}`);
        personal.push(`มีแล้ว ${b(f.emergencySavedSatang)} (${pct(f.emergencySavedSatang, f.emergencyTargetSatang)}%)${f.emergencySavedSatang < f.emergencyTargetSatang ? ` ขาดอีก ${b(f.emergencyTargetSatang - f.emergencySavedSatang)}` : ' ครบแล้ว เก่งมาก!'}`);
      } else {
        personal.push('จดรายจ่ายสักเดือน ชิกชิกจะคำนวณเป้าเงินสำรองจากค่าใช้จ่ายจริงของคุณให้');
      }
      return {
        topic,
        title: 'เงินสำรองฉุกเฉิน',
        intro: 'เงินก้อนที่ไว้ใช้ตอนตกงาน เจ็บป่วย รถเสีย โดยไม่ต้องกู้หรือรูดบัตร เป็นฐานแรกก่อนจะไปลงทุน',
        personal,
        steps: [
          'เป้าหมาย 3 เดือนของค่าใช้จ่าย (อาชีพอิสระ/รายได้ไม่แน่นอน 6–12 เดือน)',
          'เก็บในที่ถอนได้ภายใน 1–2 วันและไม่ขาดทุน: บัญชีออมทรัพย์ดอกเบี้ยสูง หรือกองทุนรวมตลาดเงิน',
          'แยกบัญชีออกจากเงินใช้จ่าย จะได้ไม่เผลอใช้',
          'ทยอยเก็บทุกเดือนจนครบ ใช้แล้วค่อยเติมกลับ',
          'ไม่ใช่เงินลงทุน: อย่าเอาไปซื้อหุ้นหรือคริปโต เพราะตอนต้องใช้อาจกำลังขาดทุน',
        ],
        example: monthlyExpense ? `ถ้าเก็บเดือนละ ${b(nice(Math.ceil(monthlyExpense * 3 / 12)))} จะได้เงินสำรอง 3 เดือนครบในราว 1 ปี` : null,
        disclaimer: null,
      };
    }
    case 'invest': {
      const personal = personalBasics(f);
      if (f.emergencyTargetSatang && f.emergencySavedSatang < f.emergencyTargetSatang) personal.push('เงินสำรองฉุกเฉินยังไม่ครบ — แนะนำทำให้ครบก่อน แล้วค่อยลงทุนด้วยเงินที่ไม่ได้ใช้ 5 ปีขึ้นไป');
      return {
        topic,
        title: 'เริ่มลงทุนแบบมือใหม่',
        intro: 'หลักง่ายๆ: ลงทุนด้วยเงินเย็น กระจายความเสี่ยง ค่าธรรมเนียมต่ำ ลงสม่ำเสมอ และถือยาว',
        personal,
        steps: [
          'ตอบตัวเองก่อน: เงินนี้จะใช้เมื่อไหร่? ใช้ภายใน 1–3 ปี → เงินฝาก/ตราสารหนี้ระยะสั้น · 5 ปีขึ้นไป → รับความผันผวนของหุ้นได้มากขึ้น',
          'กระจายความเสี่ยง: กองทุนรวม/กองทุนดัชนีซื้อหุ้นหลายร้อยตัวในทีเดียว เสี่ยงน้อยกว่าเลือกหุ้นรายตัว',
          'ดูค่าธรรมเนียมรวม (TER) — ต่างกัน 1% ต่อปี ระยะ 20 ปีผลลัพธ์ต่างกันมาก',
          'DCA: ลงเท่าๆ กันทุกเดือนอัตโนมัติ ไม่ต้องเดาจังหวะตลาด',
          'อย่าลงทุนในสิ่งที่อธิบายไม่ได้ว่าได้เงินจากอะไร และระวังการันตีผลตอบแทนสูง — ตรวจรายชื่อผู้ได้รับอนุญาตที่เว็บไซต์ ก.ล.ต.',
          'ลองเครื่องคิดเลขดอกเบี้ยทบต้นในห้องเรียนลงทุนของชิกชิก (พิมพ์ "ความรู้ลงทุน")',
        ],
        example: compoundExample(hasIncome ? nice(Math.floor(f.incomeSatang / 10)) : 200_000, 15, 500),
        disclaimer: 'ชิกชิกให้ความรู้ทั่วไป ไม่แนะนำหลักทรัพย์หรือกองทุนเฉพาะ การลงทุนมีความเสี่ยง ผู้ลงทุนควรศึกษาข้อมูลก่อนตัดสินใจ',
      };
    }
    case 'tax': {
      const personal: string[] = [];
      if (hasIncome) personal.push(`รายรับรอบนี้ ${b(f.incomeSatang)} — ถ้าเป็นเงินเดือนประจำ รายได้ทั้งปีประมาณ ${b(f.incomeSatang * 12)} ใช้ประเมินคร่าวๆ ว่าอยู่ขั้นภาษีไหน`);
      return {
        topic,
        title: 'ลดหย่อนภาษีให้คุ้ม',
        intro: 'ลดหย่อนภาษีที่ดีคือสิ่งที่ "ควรทำอยู่แล้ว" เช่น ออมเพื่อเกษียณ ทำประกันที่จำเป็น — ได้ภาษีคืนเป็นโบนัส ไม่ใช่ซื้อของเพื่อลดภาษี',
        personal,
        steps: [
          'ใช้สิทธิ์พื้นฐานให้ครบ: ส่วนตัว ประกันสังคม คู่สมรส/บุตร/อุปการะพ่อแม่ (ถ้ามี)',
          'ออมเพื่อเกษียณ: กองทุนสำรองเลี้ยงชีพ (PVD) / SSF / RMF — มีเพดานตามสัดส่วนรายได้และเงื่อนไขการถือครอง',
          'Thai ESG และประกันชีวิต/ประกันสุขภาพ ลดหย่อนได้ตามเงื่อนไข',
          'เก็บหลักฐาน (หนังสือรับรอง, e-Tax Invoice) ตั้งแต่ต้นปี ไม่ต้องรีบซื้อช่วงธันวา',
          'ยิ่งรายได้สูง (ขั้นภาษีสูง) การลดหย่อนยิ่งคุ้ม ถ้ายังไม่เสียภาษี ไม่ต้องซื้อกองทุนลดหย่อน',
          'เพดานและเงื่อนไขเปลี่ยนได้ทุกปี เช็กล่าสุดที่เว็บไซต์กรมสรรพากรก่อนตัดสินใจ',
        ],
        example: 'ตัวอย่าง: ถ้าอยู่ขั้นภาษี 10% การลดหย่อน ฿30,000 จะประหยัดภาษีได้ราว ฿3,000',
        disclaimer: 'ข้อมูลทั่วไป ไม่ใช่คำปรึกษาด้านภาษีเฉพาะบุคคล',
      };
    }
    case 'budget': {
      const personal: string[] = [];
      if (hasIncome) {
        const i = f.incomeSatang;
        personal.push(`จากรายรับรอบนี้ ${b(i)}: จำเป็น 50% = ${b(Math.floor(i / 2))} · อยากได้ 30% = ${b(Math.floor((i * 3) / 10))} · ออม/ปลดหนี้ 20% = ${b(Math.floor(i / 5))}`);
        personal.push(`ตอนนี้ใช้ไป ${pct(f.expenseSatang, i)}% ออมไป ${pct(f.savingSatang, i)}% ของรายรับ`);
      } else {
        personal.push('จดรายรับ (เช่น "ได้เงินเดือน 15,000") แล้วถามใหม่ ชิกชิกจะแบ่งงบเป็นตัวเลขให้เลย');
      }
      return {
        topic,
        title: 'จัดงบแบบ 50/30/20',
        intro: 'สูตรเริ่มต้นที่ใช้ได้กับคนส่วนใหญ่: 50% ของจำเป็น · 30% ของที่อยากได้ · 20% ออมและปลดหนี้ ปรับสัดส่วนได้ตามชีวิตจริง',
        personal,
        steps: [
          'จำเป็น (50%): ค่าที่อยู่ อาหาร เดินทาง บิล ค่าผ่อนขั้นต่ำ',
          'อยากได้ (30%): กินเที่ยว ช้อปปิ้ง สตรีมมิ่ง งานอดิเรก',
          'ออม/ปลดหนี้ (20%): โอนออกทันทีที่เงินเข้า ไม่ใช่รอเหลือ',
          'ค่าครองชีพสูง ค่าห้องแพง? ใช้ 60/20/20 ก็ได้ — สำคัญคือ "ออมก่อน" ทุกเดือน',
          'ตั้งงบรายหมวดในชิกชิก (พิมพ์ "ตั้งงบอาหาร 6000") แล้วจะเตือนที่ 50/80/100%',
        ],
        example: null,
        disclaimer: null,
      };
    }
  }
}
