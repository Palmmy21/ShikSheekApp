/**
 * User-created categories ("เพิ่มหมวดเอง"). Labels are short display names; a category is always
 * either an expense or an income category so the usual type/category checks keep working.
 */
import { CATEGORIES, getCategory, isCustomCategoryId, type Category } from '../../domain/entities/categories.ts';
import { createRepos, type Repos } from '../../infrastructure/db/repositories/index.ts';
import { MAX_CUSTOM_CATEGORIES } from '../../infrastructure/db/repositories/user-categories.ts';
import type { Sql } from '../../infrastructure/db/sql.ts';
import { ValidationError } from './transaction-service.ts';

export const CATEGORY_EMOJIS = ['🏷️', '☕', '🍺', '🎮', '💄', '👶', '🐱', '🚬', '🎁', '💡', '📱', '✈️', '🏋️', '💇', '🧧', '💳', '🛵', '🎵', '🌱', '💼', '🛒', '🏦', '🎓', '❤️'] as const;

/** Trim, collapse spaces, drop leading "ค่า"/"หมวด". */
export function cleanCategoryLabel(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^หมวด\s*/, '')
    .trim();
}

export function createCategoryService(sql: Sql, repos: Repos = createRepos(sql)) {
  const service = {
    list: (userId: string) => repos.categories.list(userId),

    async create(userId: string, kind: 'expense' | 'income', rawLabel: string, emoji?: string | null): Promise<Category> {
      const label = cleanCategoryLabel(rawLabel);
      if (label.length < 1 || label.length > 24) throw new ValidationError('label', 'ชื่อหมวดยาว 1-24 ตัวอักษรนะ');
      if (/^[\d\s.,฿]+$/.test(label)) throw new ValidationError('label', 'ชื่อหมวดต้องมีตัวอักษรด้วยนะ');
      const builtIn = CATEGORIES.find((c) => c.kind === kind && c.labelTh.split('/').some((l) => l.toLowerCase() === label.toLowerCase()));
      if (builtIn) throw new ValidationError('label', `มีหมวด "${builtIn.labelTh}" อยู่แล้วน้า`);
      if ((await repos.categories.countLive(userId)) >= MAX_CUSTOM_CATEGORIES) throw new ValidationError('limit', `เพิ่มหมวดเองได้สูงสุด ${MAX_CUSTOM_CATEGORIES} หมวด`);
      const e = emoji && emoji.length <= 8 ? emoji : kind === 'income' ? '💰' : '🏷️';
      const created = await repos.categories.insert(userId, kind, label, e);
      if (!created) throw new ValidationError('label', `มีหมวด "${label}" อยู่แล้วน้า`);
      return created;
    },

    async rename(userId: string, id: string, rawLabel: string, emoji?: string | null): Promise<Category | null> {
      const current = await repos.categories.get(userId, id);
      if (!current || current.archived) return null;
      const label = cleanCategoryLabel(rawLabel);
      if (label.length < 1 || label.length > 24) throw new ValidationError('label', 'ชื่อหมวดยาว 1-24 ตัวอักษรนะ');
      try {
        return await repos.categories.rename(userId, id, label, emoji && emoji.length <= 8 ? emoji : current.emoji);
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new ValidationError('label', `มีหมวด "${label}" อยู่แล้วน้า`);
        throw e;
      }
    },

    remove: (userId: string, id: string) => repos.categories.softDelete(userId, id),

    /**
     * A category id may be assigned only if it is built in, or a live custom category of THIS user
     * with the right kind. Loads the user's categories so labels resolve afterwards.
     */
    async assertUsable(userId: string, id: string, kind?: Category['kind']): Promise<void> {
      if (isCustomCategoryId(id)) {
        const c = await repos.categories.get(userId, id);
        if (!c || c.archived) throw new ValidationError('category', 'ไม่รู้จักหมวดนี้');
        await repos.categories.list(userId);
      } else if (!CATEGORIES.some((c) => c.id === id)) {
        throw new ValidationError('category', 'ไม่รู้จักหมวดนี้');
      }
      if (kind && getCategory(id).kind !== kind) throw new ValidationError('category', 'หมวดไม่ตรงกับประเภทรายการ');
    },
  };
  return service;
}
export type CategoryService = ReturnType<typeof createCategoryService>;
