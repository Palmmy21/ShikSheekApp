import { registerCustomCategories, type Category } from '../../../domain/entities/categories.ts';
import type { Sql } from '../sql.ts';

export const MAX_CUSTOM_CATEGORIES = 30;

interface Row {
  id: string;
  kind: 'expense' | 'income';
  label: string;
  emoji: string;
  deleted_at: unknown;
}

const toCategory = (r: Row): Category => ({
  id: r.id,
  kind: r.kind,
  labelTh: r.label,
  emoji: r.emoji,
  keywords: [],
  custom: true,
  ...(r.deleted_at ? { archived: true } : {}),
});

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `c_${Array.from(bytes, (b) => (b % 36).toString(36)).join('')}`;
}

/** Categories the user created. `list` also returns deleted ones (they still label old entries). */
export function userCategoryRepo(sql: Sql) {
  return {
    /** All of the user's categories, registered for label lookups. */
    async list(userId: string): Promise<Category[]> {
      const rows = await sql.query<Row>(
        'select id, kind, label, emoji, deleted_at from user_categories where user_id = $1 order by created_at, id',
        [userId],
      );
      const list = rows.map(toCategory);
      registerCustomCategories(list);
      return list;
    },
    async get(userId: string, id: string): Promise<Category | null> {
      const rows = await sql.query<Row>('select id, kind, label, emoji, deleted_at from user_categories where user_id = $1 and id = $2', [userId, id]);
      return rows[0] ? toCategory(rows[0]) : null;
    },
    async countLive(userId: string): Promise<number> {
      const rows = await sql.query<{ n: number }>('select count(*)::int as n from user_categories where user_id = $1 and deleted_at is null', [userId]);
      return Number(rows[0]?.n ?? 0);
    },
    /** null when a live category with the same name and kind exists. */
    async insert(userId: string, kind: 'expense' | 'income', label: string, emoji: string): Promise<Category | null> {
      const rows = await sql.query<Row>(
        `insert into user_categories (id, user_id, kind, label, emoji) values ($1, $2, $3, $4, $5)
         on conflict do nothing returning id, kind, label, emoji, deleted_at`,
        [newId(), userId, kind, label, emoji],
      );
      if (!rows[0]) return null;
      const c = toCategory(rows[0]);
      registerCustomCategories([c]);
      return c;
    },
    async rename(userId: string, id: string, label: string, emoji: string): Promise<Category | null> {
      const rows = await sql.query<Row>(
        `update user_categories set label = $3, emoji = $4 where user_id = $1 and id = $2 and deleted_at is null
         returning id, kind, label, emoji, deleted_at`,
        [userId, id, label, emoji],
      );
      if (!rows[0]) return null;
      const c = toCategory(rows[0]);
      registerCustomCategories([c]);
      return c;
    },
    async softDelete(userId: string, id: string): Promise<boolean> {
      const rows = await sql.query<Row>(
        'update user_categories set deleted_at = now() where user_id = $1 and id = $2 and deleted_at is null returning id, kind, label, emoji, deleted_at',
        [userId, id],
      );
      if (rows[0]) registerCustomCategories([toCategory(rows[0])]);
      return rows.length === 1;
    },
  };
}
export type UserCategoryRepo = ReturnType<typeof userCategoryRepo>;
