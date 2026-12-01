'use client';
/** The user's own categories: a small inline "new category" form and a manager for Settings. */
import { useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, type Category } from '@/lib/liff-api';
import { CategoryIcon } from '@/components/icons';

export const CATEGORY_EMOJIS = ['🏷️', '☕', '🍺', '🎮', '💄', '👶', '🐱', '🚬', '🎁', '💡', '📱', '✈️', '🏋️', '💇', '🧧', '💳', '🛵', '🎵', '🌱', '💼', '🛒', '🏦', '🎓', '❤️'];

export async function createCategory(kind: 'income' | 'expense', label: string, emoji: string): Promise<Category> {
  return api<Category>('/categories', { method: 'POST', body: { kind, label, emoji } });
}

/** Inline form; calls onDone with the created/renamed category. */
export function CategoryForm({
  kind, initial, onDone, onCancel,
}: {
  kind: 'income' | 'expense';
  initial?: Category;
  onDone: (c: Category) => void;
  onCancel: () => void;
}) {
  const [label, setLabel] = useState(initial?.label ?? '');
  const [emoji, setEmoji] = useState(initial?.emoji || (kind === 'income' ? '💰' : '🏷️'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emojis = CATEGORY_EMOJIS.includes(emoji) ? CATEGORY_EMOJIS : [emoji, ...CATEGORY_EMOJIS];

  async function save() {
    if (!label.trim()) return setError('ตั้งชื่อหมวดก่อนนะ');
    setBusy(true);
    setError(null);
    try {
      const c = initial
        ? await api<Category>(`/categories/${initial.id}`, { method: 'PATCH', body: { label, emoji } })
        : await createCategory(kind, label, emoji);
      onDone(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="catform">
      <div className="catform__row">
        <span className="catform__preview" aria-hidden="true">{emoji}</span>
        <input
          autoFocus
          maxLength={24}
          placeholder={kind === 'income' ? 'เช่น ขายของออนไลน์' : 'เช่น กาแฟ, ค่าขนมลูก'}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void save(); } }}
          aria-label="ชื่อหมวด"
        />
      </div>
      <div className="catform__emojis" role="radiogroup" aria-label="ไอคอน">
        {emojis.map((e) => (
          <button type="button" key={e} role="radio" aria-checked={emoji === e} className={emoji === e ? 'is-on' : ''} onClick={() => setEmoji(e)}>{e}</button>
        ))}
      </div>
      {error && <p className="form__error" role="alert">{error}</p>}
      <div className="catform__actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}><X size={16} /> ยกเลิก</button>
        <button type="button" className="btn btn--primary" onClick={save} disabled={busy}><Check size={16} /> {initial ? 'บันทึก' : 'เพิ่มหมวด'}</button>
      </div>
    </div>
  );
}

/** Settings section: list, add, rename, delete own categories. */
export function CategoryManager({ categories, onChanged, toast }: { categories: Category[]; onChanged: () => void; toast: (t: string) => void }) {
  const mine = categories.filter((c) => c.custom);
  const [adding, setAdding] = useState<'income' | 'expense' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);

  async function remove(c: Category) {
    if (armed !== c.id) return setArmed(c.id);
    try {
      await api(`/categories/${c.id}`, { method: 'DELETE' });
      toast('ลบหมวดแล้ว รายการเก่ายังอยู่ครบ');
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'ลบไม่สำเร็จ');
    }
    setArmed(null);
  }

  return (
    <section className="card">
      <div className="card__head"><h3>หมวดหมู่ของฉัน</h3></div>
      <p className="muted small">เพิ่มหมวดที่ใช้บ่อยเอง แล้วเลือกตอนจด หรือพิมพ์ชื่อหมวดในแชต เช่น &quot;กาแฟ 60&quot;</p>
      {mine.length > 0 && (
        <ul className="rows">
          {mine.map((c) => (
            <li key={c.id} className="rows__item">
              {editing === c.id ? (
                <CategoryForm kind={c.kind === 'income' ? 'income' : 'expense'} initial={c} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); toast('แก้ไขแล้ว'); onChanged(); }} />
              ) : (
                <>
                  <CategoryIcon id={c.id} emoji={c.emoji} size={34} />
                  <span className="rows__main">{c.label}<small>{c.kind === 'income' ? 'รายรับ' : 'รายจ่าย'}</small></span>
                  <button className="icon-btn" aria-label={`แก้ไข ${c.label}`} onClick={() => setEditing(c.id)}><Pencil size={17} /></button>
                  <button className={`icon-btn${armed === c.id ? ' neg' : ''}`} aria-label={armed === c.id ? 'แตะอีกครั้งเพื่อลบ' : `ลบ ${c.label}`} onClick={() => remove(c)}><Trash2 size={17} /></button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <CategoryForm kind={adding} onCancel={() => setAdding(null)} onDone={(c) => { setAdding(null); toast(`เพิ่มหมวด ${c.emoji} ${c.label} แล้ว`); onChanged(); }} />
      ) : (
        <div className="btn-row">
          <button className="btn btn--ghost" onClick={() => setAdding('expense')}><Plus size={16} /> หมวดรายจ่าย</button>
          <button className="btn btn--ghost" onClick={() => setAdding('income')}><Plus size={16} /> หมวดรายรับ</button>
        </div>
      )}
    </section>
  );
}
