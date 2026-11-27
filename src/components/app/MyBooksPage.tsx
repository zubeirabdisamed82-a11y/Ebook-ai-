import { useCallback, useEffect, useState } from 'react';
import { BookOpen, LayoutGrid, List, Loader2, Search, Trash2 } from 'lucide-react';
import type { AppRoute, BookRecord } from '../../types';
import { apiFetch } from '../../utils/apiFetch';
import { BookEditor } from './BookEditor';

export function BookCard({
  book,
  viewMode,
  onOpen,
  onDelete,
}: {
  book: BookRecord;
  viewMode: 'grid' | 'list';
  onOpen: (book: BookRecord) => void;
  onDelete: (bookId: string) => void;
}) {
  const chaptersCount = book.chapters.length > 0 ? book.chapters.length : book.planChapters.length;
  const formattedDate = new Date(book.updatedAt).toLocaleDateString();

  if (viewMode === 'list') {
    return (
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E8E8E8] bg-white px-5 py-4 transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:hover:border-[#F5F5F5]">
        <div className="min-w-0">
          <h3 className="font-display truncate text-[16px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            {book.title}
          </h3>
          <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            {book.bookType} · <span className="tabular-nums">{chaptersCount}</span> chapters · Updated{' '}
            {formattedDate}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="rounded-md bg-[#F4F4F4] px-2.5 py-1 text-[12px] font-medium text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]">
            {book.status}
          </span>
          <button
            type="button"
            onClick={() => onOpen(book)}
            className="cursor-pointer rounded-full bg-[#0A0A0A] px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
          >
            Open
          </button>
          <button
            type="button"
            onClick={() => onDelete(book.id)}
            aria-label={`Delete ${book.title}`}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#E8E8E8] text-[#6B6B6B] hover:border-[#991B1B] hover:text-[#991B1B] dark:border-[#262628] dark:text-[#A1A1AA] dark:hover:border-[#F87171] dark:hover:text-[#F87171]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col justify-between rounded-[20px] border border-[#E8E8E8] bg-white p-5 transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:hover:border-[#F5F5F5]">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA]">
            {book.bookType}
          </span>
          <span className="rounded-md bg-[#F4F4F4] px-2 py-0.5 text-[12px] font-medium text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]">
            {book.status}
          </span>
        </div>
        <h3 className="font-display mt-3 text-[17px] font-bold leading-[1.35] text-[#0A0A0A] dark:text-[#F5F5F5]">
          {book.title}
        </h3>
        <p className="mt-2 tabular-nums text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
          {chaptersCount} chapters · {formattedDate}
        </p>
      </div>
      <div className="mt-5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onOpen(book)}
          className="flex-1 cursor-pointer rounded-full bg-[#0A0A0A] py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
        >
          Open Book
        </button>
        <button
          type="button"
          onClick={() => onDelete(book.id)}
          aria-label={`Delete ${book.title}`}
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#E8E8E8] text-[#6B6B6B] hover:border-[#991B1B] hover:text-[#991B1B] dark:border-[#262628] dark:text-[#A1A1AA] dark:hover:border-[#F87171] dark:hover:text-[#F87171]"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

interface MyBooksPageProps {
  authenticated: boolean;
  geminiEnabled: boolean;
  openaiEnabled: boolean;
  onNavigate: (to: AppRoute) => void;
}

const BOOK_TABS = ['All', 'Drafts', 'In Progress', 'Completed'] as const;

export function MyBooksPage({
  authenticated,
  geminiEnabled,
  openaiEnabled,
  onNavigate,
}: MyBooksPageProps) {
  const [activeTab, setActiveTab] = useState<(typeof BOOK_TABS)[number]>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'title'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedBook, setSelectedBook] = useState<BookRecord | null>(null);

  const loadBooks = useCallback(async () => {
    if (!authenticated) {
      setBooks([]);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/books');
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Unable to load books.');
        return;
      }
      setBooks(data.books ?? []);
    } catch {
      setErrorMsg('Network error loading your books.');
    } finally {
      setLoading(false);
    }
  }, [authenticated]);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  const handleDelete = async (bookId: string) => {
    try {
      const res = await apiFetch(`/api/books/${encodeURIComponent(bookId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        setBooks((prev) => prev.filter((b) => b.id !== bookId));
      }
    } catch {
      setErrorMsg('Failed to delete book.');
    }
  };

  if (selectedBook) {
    return (
      <BookEditor
        book={selectedBook}
        geminiEnabled={geminiEnabled}
        openaiEnabled={openaiEnabled}
        backLabel="Back to My Books"
        onBack={() => {
          setSelectedBook(null);
          loadBooks();
        }}
        onBookUpdated={(updated) => {
          setSelectedBook(updated);
          setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        }}
      />
    );
  }

  const filteredBooks = books
    .filter((book) => {
      if (activeTab === 'Drafts' && book.status !== 'Draft') return false;
      if (activeTab === 'In Progress' && book.status !== 'In Progress') return false;
      if (activeTab === 'Completed' && book.status !== 'Completed') return false;
      if (searchQuery.trim() && !book.title.toLowerCase().includes(searchQuery.trim().toLowerCase())) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'oldest') return a.updatedAt.localeCompare(b.updatedAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  return (
    <div className="mx-auto max-w-[1040px] px-5 py-10 sm:px-8 sm:py-12">
      <header className="border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
          My Books
        </h1>
        <p className="mt-1.5 text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
          Manage your drafts, works in progress, and completed books.
        </p>
      </header>

      {/* Tabs + Search + Sort + Grid/List Controls */}
      <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E8E8E8] bg-white p-1 dark:border-[#262628] dark:bg-[#141416]">
          {BOOK_TABS.map((tab) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-[13px] transition-colors ${
                  isActive
                    ? 'bg-[#F4F4F4] font-semibold text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]'
                    : 'font-medium text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6B6B] dark:text-[#A1A1AA]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search books..."
              aria-label="Search books"
              className="h-10 w-full rounded-xl border border-[#E8E8E8] bg-white pl-9 pr-3 text-[14px] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'title')}
            aria-label="Sort books"
            className="h-10 cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3 text-[13px] font-medium text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
          >
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="title">Sort: Title A–Z</option>
          </select>

          <div
            className="flex items-center rounded-xl border border-[#E8E8E8] bg-white p-1 dark:border-[#262628] dark:bg-[#141416]"
            role="group"
            aria-label="View mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              aria-label="Grid view"
              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[#F4F4F4] text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]'
                  : 'text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              aria-label="List view"
              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                viewMode === 'list'
                  ? 'bg-[#F4F4F4] text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]'
                  : 'text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <p role="alert" className="mt-6 text-[13px] font-medium text-[#991B1B] dark:text-[#F87171]">
          {errorMsg}
        </p>
      )}

      {loading ? (
        <div className="mt-12 flex items-center justify-center py-16 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0A0A0A] dark:text-[#F5F5F5]" />
          <span>Loading your books...</span>
        </div>
      ) : filteredBooks.length > 0 ? (
        <div
          className={
            viewMode === 'grid'
              ? 'mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3'
              : 'mt-8 space-y-3'
          }
        >
          {filteredBooks.map((book) => (
            <BookCard
              key={book.id}
              book={book}
              viewMode={viewMode}
              onOpen={(b) => setSelectedBook(b)}
              onDelete={handleDelete}
            />
          ))}
        </div>
      ) : (
        <div className="mt-10 flex flex-col items-center justify-center rounded-[20px] border border-[#E8E8E8] bg-white px-6 py-20 text-center dark:border-[#262628] dark:bg-[#141416]">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#E8E8E8] bg-white dark:border-[#262628] dark:bg-[#0B0B0C]">
            <BookOpen
              className="h-5 w-5 text-[#0A0A0A] dark:text-[#F5F5F5]"
              strokeWidth={1.9}
              aria-hidden="true"
            />
          </div>
          <h2 className="font-display mt-5 text-[20px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            {authenticated ? 'No books yet' : 'Log in to view your books'}
          </h2>
          <p className="mt-2 max-w-[380px] text-[14px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA]">
            {authenticated
              ? 'Create a book plan or draft in Create Ebook to edit and save it here.'
              : 'Sign in to create, edit, and save your books across sessions.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate(authenticated ? '/app/create' : '/login')}
            className="mt-6 cursor-pointer rounded-full bg-[#0A0A0A] px-6 py-2.5 text-[14px] font-semibold text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
          >
            {authenticated ? 'Create Ebook' : 'Log In'}
          </button>
        </div>
      )}
    </div>
  );
}
