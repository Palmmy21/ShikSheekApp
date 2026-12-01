/**
 * "ถามชิกชิก" answer card: the user's own numbers first, then concrete steps and a worked example.
 */
import { ADVICE_LABEL, ADVICE_TOPICS, type Advice, type AdviceTopic } from '../../../application/advice/advice.ts';
import type { FlexMessage, Message } from '../../../infrastructure/line/messages.ts';
import { quickReply, text } from '../../../infrastructure/line/messages.ts';
import { mascotUrl } from '../mascot.ts';
import { pb } from './actions.ts';
import { flex } from './common.ts';
import { BRAND, bubble, button, card, hbox, header, txt, vbox } from './theme.ts';

const TOPIC_ACTION: Partial<Record<AdviceTopic, ReturnType<typeof pb>>> = {
  grow: pb('แผนการเงินของฉัน', 'wealth_plan'),
  save_more: pb('🎯 ตั้งเป้าออม', 'goal_add', {}, { inputOption: 'openKeyboard' }),
  emergency: pb('🛟 สร้างเป้าเงินสำรอง', 'wealth_emergency'),
  debt: pb('📅 จดค่างวด/หนี้', 'fc_add', {}, { inputOption: 'openKeyboard' }),
  budget: pb('🎯 ตั้งงบรายหมวด', 'budget_add'),
  earn_more: pb('💰 จดรายรับ', 'add_income'),
};

/** Other topics as quick replies so the conversation can keep going. */
export function adviceTopicsQuickReply(except?: AdviceTopic) {
  return ADVICE_TOPICS.filter((t) => t !== except).map((t) => pb(ADVICE_LABEL[t], 'advice', { t }, { displayText: ADVICE_LABEL[t] }));
}

export function adviceMessage(a: Advice): FlexMessage {
  const steps = a.steps.map((s, i) =>
    hbox([txt(`${i + 1}`, { size: 'sm', weight: 'bold', color: BRAND.red, flex: 0 }), txt(s, { size: 'sm', flex: 1 })], { spacing: 'md' }),
  );
  const action = TOPIC_ACTION[a.topic];
  const m = flex(
    `ชิกชิกตอบ: ${a.title}`,
    bubble({
      header: header('ถามชิกชิก', a.title, mascotUrl('smart')),
      body: [
        txt(a.intro),
        ...(a.personal.length
          ? [card([txt('📊 จากข้อมูลของคุณ', { size: 'xs', weight: 'bold', color: BRAND.deepRed }), ...a.personal.map((p) => txt(`• ${p}`, { size: 'sm' }))], { backgroundColor: BRAND.softYellow })]
          : []),
        card([txt('ทำแบบนี้', { size: 'xs', weight: 'bold', color: BRAND.muted }), ...steps], { spacing: 'md' }),
        ...(a.example ? [vbox([txt(`💡 ${a.example}`, { size: 'xs' })], { paddingStart: '4px', paddingEnd: '4px' })] : []),
        ...(a.disclaimer ? [txt(a.disclaimer, { size: 'xxs', color: BRAND.muted })] : []),
      ],
      footer: action ? [button(action, 'secondary')] : [],
    }),
  );
  m.quickReply = quickReply(adviceTopicsQuickReply(a.topic));
  return m;
}

export function adviceMenuMessage(): Message {
  return text(
    'ถามเรื่องเงินได้ทุกเรื่องเลย 🐔\nเลือกหัวข้อ หรือพิมพ์คำถามมาเองก็ได้ เช่น "ทำยังไงให้เงินงอกเงย" "เก็บเงินไม่อยู่ทำไงดี" "ควรมีเงินสำรองเท่าไหร่"',
    quickReply(adviceTopicsQuickReply()),
  );
}

/** Free-form AI answer (only for questions the built-in topics don't cover). */
export function aiAdviceMessage(answer: string): Message {
  return text(`🐔 ${answer}\n\n— ข้อมูลเพื่อการเรียนรู้ ไม่ใช่คำแนะนำการลงทุนเฉพาะบุคคล`, quickReply(adviceTopicsQuickReply()));
}
