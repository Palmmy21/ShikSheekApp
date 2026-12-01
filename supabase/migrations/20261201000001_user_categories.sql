-- Categories the user adds themselves ("เพิ่มหมวดเอง"). Ids are random ("c_…") and never reused, so
-- transactions/budgets/fixed costs can keep referring to them in their existing text category_id
-- columns. Deleting a category only hides it from pickers; old entries keep their label.
create table user_categories (
  id          text primary key check (id ~ '^c_[a-z0-9]{12,20}$'),
  user_id     text not null references users(line_user_id) on delete cascade,
  kind        text not null check (kind in ('expense', 'income')),
  label       text not null check (char_length(label) between 1 and 24),
  emoji       text not null default '🏷️' check (char_length(emoji) between 1 and 8),
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index user_categories_user_idx on user_categories (user_id);
-- one live category per name and kind per user
create unique index user_categories_label_uq on user_categories (user_id, kind, lower(label)) where deleted_at is null;
alter table user_categories enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on user_categories from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on user_categories from authenticated';
  end if;
end;
$$;
