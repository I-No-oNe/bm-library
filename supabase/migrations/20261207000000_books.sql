-- Library catalog. Filled from data/tblbooks2026.xlsx by scripts/sync_books.py (the "Database"
-- GitHub workflow), so the Excel file stays the place where books are edited.
create table if not exists public.books (
  id           text primary key,              -- codeID in the Excel file
  code         text not null,                 -- Dewey code, padded: 104.20
  title        text,
  author       text,
  nickname     text,
  contributors text,
  donors       text,
  in_book      text,
  publisher    text,
  city         text,
  year         text,
  notes        text,
  vols         integer,
  copies       integer,
  parent       text,                          -- id of the book this work is bound inside
  alias        boolean not null default false,-- another name for the parent, not a separate work
  updated_at   timestamptz not null default now()
);

create index if not exists books_code_idx on public.books (code);
create index if not exists books_updated_at_idx on public.books (updated_at desc);

-- Anyone may read the catalog; only the service role (the sync workflow) writes.
grant select on public.books to anon, authenticated;
alter table public.books enable row level security;
drop policy if exists "books are public" on public.books;
create policy "books are public" on public.books for select to anon, authenticated using (true);
