import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { SessionUser } from '../auth.js';
import { getEffectiveSupabaseConfig } from '../integrationsStore.js';
import type { BookBlueprint } from './bookEngine.js';

export interface BookChapter {
  id: string;
  title: string;
  content: string;
  brief?: string;
  summary?: string;
  visualPrompt?: string;
  wordCount?: number;
  updatedAt: string;
}

export interface BookRecord {
  id: string;
  userId: string;
  title: string;
  prompt: string;
  bookType: string;
  status: 'Draft' | 'In Progress' | 'Completed';
  planChapters: string[];
  planApproved: boolean;
  chapters: BookChapter[];
  blueprint?: Partial<BookBlueprint>;
  createdAt: string;
  updatedAt: string;
}

interface LocalBooksFile {
  books: BookRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const LOCAL_BOOKS_PATH = path.join(DATA_DIR, 'books_store.json');

function readLocalBooks(): LocalBooksFile {
  if (!fs.existsSync(LOCAL_BOOKS_PATH)) {
    return { books: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(LOCAL_BOOKS_PATH, 'utf8')) as LocalBooksFile;
    return { books: Array.isArray(parsed.books) ? parsed.books : [] };
  } catch {
    return { books: [] };
  }
}

function writeLocalBooks(data: LocalBooksFile): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(LOCAL_BOOKS_PATH, JSON.stringify(data, null, 2), { mode: 0o600 });
}

interface SupabaseBookRow {
  id: string;
  user_id: string;
  title: string;
  prompt: string;
  book_type: string;
  status: 'Draft' | 'In Progress' | 'Completed';
  plan_chapters: string[];
  plan_approved: boolean;
  chapters: BookChapter[];
  blueprint?: Partial<BookBlueprint> | null;
  created_at: string;
  updated_at: string;
}

function mapSupabaseRow(row: SupabaseBookRow): BookRecord {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    prompt: row.prompt ?? '',
    bookType: row.book_type ?? 'Ebook',
    status: row.status,
    planChapters: Array.isArray(row.plan_chapters) ? row.plan_chapters : [],
    planApproved: Boolean(row.plan_approved),
    chapters: Array.isArray(row.chapters) ? row.chapters : [],
    blueprint: row.blueprint ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getSupabaseRestForUser(_user: SessionUser): {
  url: string;
  headers: Record<string, string>;
} | null {
  const supa = getEffectiveSupabaseConfig();
  if (!supa.fullEnabled || !supa.url || !supa.serviceRoleKey) {
    return null;
  }

  return {
    url: supa.url,
    headers: {
      apikey: supa.serviceRoleKey,
      Authorization: `Bearer ${supa.serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
  };
}

export async function listUserBooks(user: SessionUser): Promise<BookRecord[]> {
  const supa = getSupabaseRestForUser(user);
  if (supa) {
    const res = await fetch(
      `${supa.url}/rest/v1/books?user_id=eq.${encodeURIComponent(user.userId)}&order=updated_at.desc`,
      { headers: supa.headers },
    );
    if (res.ok) {
      const rows = (await res.json()) as SupabaseBookRow[];
      return rows.map(mapSupabaseRow);
    }
  }

  const store = readLocalBooks();
  return store.books
    .filter((b) => b.userId === user.userId)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export async function getUserBookById(
  user: SessionUser,
  bookId: string,
): Promise<BookRecord | null> {
  const supa = getSupabaseRestForUser(user);
  if (supa) {
    const res = await fetch(
      `${supa.url}/rest/v1/books?id=eq.${encodeURIComponent(bookId)}&user_id=eq.${encodeURIComponent(user.userId)}&select=*`,
      { headers: supa.headers },
    );
    if (res.ok) {
      const rows = (await res.json()) as SupabaseBookRow[];
      return rows[0] ? mapSupabaseRow(rows[0]) : null;
    }
  }

  const store = readLocalBooks();
  return store.books.find((b) => b.id === bookId && b.userId === user.userId) ?? null;
}

export async function createUserBook(
  user: SessionUser,
  input: {
    title: string;
    prompt: string;
    bookType?: string;
    planChapters: string[];
    planApproved?: boolean;
    chapters?: BookChapter[];
    blueprint?: Partial<BookBlueprint>;
    status?: BookRecord['status'];
  },
): Promise<BookRecord> {
  const now = new Date().toISOString();
  const status: BookRecord['status'] = input.status ?? 'Draft';

  const supa = getSupabaseRestForUser(user);
  if (supa) {
    const baseBody = {
      user_id: user.userId,
      title: input.title,
      prompt: input.prompt,
      book_type: input.bookType ?? 'Ebook',
      status,
      plan_chapters: input.planChapters,
      plan_approved: Boolean(input.planApproved),
      chapters: input.chapters ?? [],
    };
    const bodyWithBlueprint = input.blueprint
      ? { ...baseBody, blueprint: input.blueprint }
      : baseBody;

    let res = await fetch(`${supa.url}/rest/v1/books`, {
      method: 'POST',
      headers: { ...supa.headers, Prefer: 'return=representation' },
      body: JSON.stringify(bodyWithBlueprint),
    });

    // If 005_book_blueprint.sql hasn't been applied yet, retry cleanly without blueprint column
    if (!res.ok && input.blueprint) {
      res = await fetch(`${supa.url}/rest/v1/books`, {
        method: 'POST',
        headers: { ...supa.headers, Prefer: 'return=representation' },
        body: JSON.stringify(baseBody),
      });
    }

    if (res.ok) {
      const rows = (await res.json()) as SupabaseBookRow[];
      if (rows[0]) {
        const mapped = mapSupabaseRow(rows[0]);
        if (!mapped.blueprint && input.blueprint) mapped.blueprint = input.blueprint;
        return mapped;
      }
    }
  }

  const record: BookRecord = {
    id: crypto.randomUUID(),
    userId: user.userId,
    title: input.title,
    prompt: input.prompt,
    bookType: input.bookType ?? 'Ebook',
    status,
    planChapters: input.planChapters,
    planApproved: Boolean(input.planApproved),
    chapters: input.chapters ?? [],
    blueprint: input.blueprint,
    createdAt: now,
    updatedAt: now,
  };
  const store = readLocalBooks();
  store.books.unshift(record);
  writeLocalBooks(store);
  return record;
}

export async function updateUserBook(
  user: SessionUser,
  bookId: string,
  patch: Partial<{
    title: string;
    prompt: string;
    bookType: string;
    status: BookRecord['status'];
    planChapters: string[];
    planApproved: boolean;
    chapters: BookChapter[];
    blueprint: Partial<BookBlueprint>;
  }>,
): Promise<BookRecord | null> {
  const now = new Date().toISOString();
  const supa = getSupabaseRestForUser(user);

  if (supa) {
    const dbPatch: Record<string, unknown> = { updated_at: now };
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.prompt !== undefined) dbPatch.prompt = patch.prompt;
    if (patch.bookType !== undefined) dbPatch.book_type = patch.bookType;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.planChapters !== undefined) dbPatch.plan_chapters = patch.planChapters;
    if (patch.planApproved !== undefined) dbPatch.plan_approved = patch.planApproved;
    if (patch.chapters !== undefined) dbPatch.chapters = patch.chapters;
    if (patch.blueprint !== undefined) dbPatch.blueprint = patch.blueprint;

    let res = await fetch(
      `${supa.url}/rest/v1/books?id=eq.${encodeURIComponent(bookId)}&user_id=eq.${encodeURIComponent(user.userId)}`,
      {
        method: 'PATCH',
        headers: { ...supa.headers, Prefer: 'return=representation' },
        body: JSON.stringify(dbPatch),
      },
    );

    if (!res.ok && patch.blueprint !== undefined) {
      const { blueprint: _ignored, ...fallbackPatch } = dbPatch;
      res = await fetch(
        `${supa.url}/rest/v1/books?id=eq.${encodeURIComponent(bookId)}&user_id=eq.${encodeURIComponent(user.userId)}`,
        {
          method: 'PATCH',
          headers: { ...supa.headers, Prefer: 'return=representation' },
          body: JSON.stringify(fallbackPatch),
        },
      );
    }

    if (res.ok) {
      const rows = (await res.json()) as SupabaseBookRow[];
      if (rows[0]) {
        const mapped = mapSupabaseRow(rows[0]);
        if (!mapped.blueprint && patch.blueprint) mapped.blueprint = patch.blueprint;
        return mapped;
      }
      return null;
    }
  }

  const store = readLocalBooks();
  const idx = store.books.findIndex((b) => b.id === bookId && b.userId === user.userId);
  if (idx === -1) return null;

  store.books[idx] = {
    ...store.books[idx],
    ...patch,
    updatedAt: now,
  };
  writeLocalBooks(store);
  return store.books[idx];
}

export async function deleteUserBook(user: SessionUser, bookId: string): Promise<boolean> {
  const supa = getSupabaseRestForUser(user);
  if (supa) {
    const res = await fetch(
      `${supa.url}/rest/v1/books?id=eq.${encodeURIComponent(bookId)}&user_id=eq.${encodeURIComponent(user.userId)}`,
      { method: 'DELETE', headers: supa.headers },
    );
    if (res.ok) return true;
  }

  const store = readLocalBooks();
  const before = store.books.length;
  store.books = store.books.filter((b) => !(b.id === bookId && b.userId === user.userId));
  if (store.books.length === before) return false;
  writeLocalBooks(store);
  return true;
}

export async function uploadBookAssetToStorage(
  user: SessionUser,
  bookId: string,
  fileName: string,
  mimeType: string,
  base64Data: string,
): Promise<{ storagePath: string; storedInSupabase: boolean }> {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${user.userId}/${bookId}/${Date.now()}-${safeName}`;
  const supa = getEffectiveSupabaseConfig();

  if (supa.fullEnabled && supa.url && supa.serviceRoleKey) {
    const buffer = Buffer.from(base64Data, 'base64');
    const uploadRes = await fetch(
      `${supa.url}/storage/v1/object/book-assets/${storagePath}`,
      {
        method: 'POST',
        headers: {
          apikey: supa.serviceRoleKey,
          Authorization: `Bearer ${supa.serviceRoleKey}`,
          'Content-Type': mimeType || 'application/octet-stream',
          'x-upsert': 'true',
        },
        body: buffer,
      },
    );
    if (uploadRes.ok) {
      await fetch(`${supa.url}/rest/v1/book_assets`, {
        method: 'POST',
        headers: {
          apikey: supa.serviceRoleKey,
          Authorization: `Bearer ${supa.serviceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          user_id: user.userId,
          book_id: bookId,
          storage_path: storagePath,
          file_name: fileName,
          mime_type: mimeType,
          size_bytes: buffer.length,
        }),
      });
      return { storagePath, storedInSupabase: true };
    }
  }

  return { storagePath, storedInSupabase: false };
}
