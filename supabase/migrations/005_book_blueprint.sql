-- Ebook AI: Rich Editorial Blueprint Column on Books Table
-- Safe additive migration preserving existing RLS policies and rows.

ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS blueprint jsonb NOT NULL DEFAULT '{}'::jsonb;
