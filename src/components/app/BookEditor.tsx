import { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Edit3,
  FileText,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { BookChapter, BookRecord } from '../../types';
import { apiFetch } from '../../utils/apiFetch';
import {
  countBookWords,
  countWordsInText,
  exportBookAsDocx,
  exportBookAsEpub,
  exportBookAsMarkdown,
  printBookAsPdf,
  renderMarkdownToHtml,
} from '../../utils/bookExport';

interface BookEditorProps {
  book: BookRecord;
  geminiEnabled: boolean;
  openaiEnabled: boolean;
  backLabel: string;
  onBack: () => void;
  onBookUpdated: (updated: BookRecord) => void;
}

const AI_QUICK_PRESETS = [
  {
    label: 'Expand Depth',
    instruction:
      'Expand this chapter with deeper nuance, stronger transitions, vivid detail, and richer explanations while keeping the book voice consistent.',
  },
  {
    label: 'Concrete Examples',
    instruction:
      'Add two concrete, relatable real-world examples or narrative scenes that illustrate the core ideas of this chapter vividly.',
  },
  {
    label: 'Tighten & Polish',
    instruction:
      'Tighten the prose for maximum clarity, rhythm, and editorial polish. Remove repetition and sharpen every paragraph.',
  },
  {
    label: 'Key Takeaways',
    instruction:
      'Keep the narrative and add a crisp ### Key Takeaways section at the end with 3-4 actionable or memorable takeaways.',
  },
] as const;

export function BookEditor({
  book,
  geminiEnabled,
  openaiEnabled,
  backLabel,
  onBack,
  onBookUpdated,
}: BookEditorProps) {
  const aiEnabled = geminiEnabled || openaiEnabled;
  const bothAiEnabled = geminiEnabled && openaiEnabled;
  const [aiProvider, setAiProvider] = useState<'auto' | 'gemini' | 'openai'>('auto');
  const [title, setTitle] = useState(book.title);
  const [status, setStatus] = useState<BookRecord['status']>(book.status);
  const [chapters, setChapters] = useState<BookChapter[]>(() => {
    if (book.chapters.length > 0) return book.chapters;
    if (book.planChapters.length > 0) {
      return book.planChapters.map((chTitle, idx) => ({
        id: `ch-${idx + 1}`,
        title: chTitle,
        content: '',
        brief: book.blueprint?.chapterBriefs?.[idx]?.objective,
        visualPrompt: book.blueprint?.chapterBriefs?.[idx]?.visualPrompt,
        updatedAt: new Date().toISOString(),
      }));
    }
    return [
      {
        id: 'ch-1',
        title: 'Chapter 1: Opening',
        content: '',
        updatedAt: new Date().toISOString(),
      },
    ];
  });

  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [assistInstruction, setAssistInstruction] = useState('');
  const [assisting, setAssisting] = useState(false);
  const [previousContentBackup, setPreviousContentBackup] = useState<{
    chapterId: string;
    content: string;
  } | null>(null);

  const activeChapter = chapters[activeIndex] ?? chapters[0];
  const liveBook: BookRecord = {
    ...book,
    title: title.trim() || 'Untitled Book',
    status,
    chapters,
    planChapters: chapters.map((c) => c.title),
  };
  const totalWords = countBookWords(liveBook);
  const activeWords = countWordsInText(activeChapter?.content || '');
  const estReadingMinutes = Math.max(1, Math.round(totalWords / 230));

  const handleSaveBook = async (nextChapters = chapters) => {
    setSaving(true);
    setErrorMsg(null);
    setSavedNotice(null);

    try {
      const res = await apiFetch(`/api/books/${encodeURIComponent(book.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          title: title.trim() || 'Untitled Book',
          status,
          chapters: nextChapters,
          planChapters: nextChapters.map((c) => c.title),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save changes.');
        return;
      }
      onBookUpdated(data.book);
      setSavedNotice('Saved');
      window.setTimeout(() => setSavedNotice(null), 2200);
    } catch {
      setErrorMsg('Network error while saving book.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateActiveChapter = (patch: Partial<BookChapter>) => {
    setChapters((prev) =>
      prev.map((ch, idx) =>
        idx === activeIndex ? { ...ch, ...patch, updatedAt: new Date().toISOString() } : ch,
      ),
    );
  };

  const handleAddChapter = () => {
    const next: BookChapter = {
      id: `ch-${Date.now()}`,
      title: `Chapter ${chapters.length + 1}: New Chapter`,
      content: '',
      updatedAt: new Date().toISOString(),
    };
    const nextList = [...chapters, next];
    setChapters(nextList);
    setActiveIndex(nextList.length - 1);
  };

  const handleRemoveChapter = (idx: number) => {
    if (chapters.length <= 1) return;
    const nextList = chapters.filter((_, i) => i !== idx);
    setChapters(nextList);
    setActiveIndex((prev) => Math.max(0, Math.min(prev, nextList.length - 1)));
  };

  const handleMoveChapter = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= chapters.length) return;
    const copy = [...chapters];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setChapters(copy);
    if (activeIndex === idx) setActiveIndex(target);
    else if (activeIndex === target) setActiveIndex(idx);
  };

  const buildPriorRecaps = (beforeIdx: number): string[] =>
    chapters.slice(Math.max(0, beforeIdx - 4), beforeIdx).map((ch, offset) => {
      const num = Math.max(0, beforeIdx - 4) + offset + 1;
      const snippet = ch.summary || (ch.content || '').slice(0, 220).replace(/\s+/g, ' ');
      return `Ch ${num} (${ch.title}): ${snippet || 'Outlined'}`;
    });

  const handleGenerateActiveChapter = async () => {
    if (!aiEnabled || !activeChapter) return;
    setAssisting(true);
    setErrorMsg(null);
    setPreviousContentBackup({
      chapterId: activeChapter.id,
      content: activeChapter.content,
    });

    try {
      const res = await apiFetch(`/api/books/${encodeURIComponent(book.id)}/chapters/generate-one`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          chapterIndex: activeIndex,
          chapterTitle: activeChapter.title,
          allChapterTitles: chapters.map((c) => c.title),
          priorRecaps: buildPriorRecaps(activeIndex),
          provider: aiProvider,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Chapter generation failed.');
        return;
      }

      const generated = data.chapter as {
        title: string;
        content: string;
        summary?: string;
        visualPrompt?: string;
        wordCount?: number;
      };

      const nextChapters = chapters.map((ch, idx) =>
        idx === activeIndex
          ? {
              ...ch,
              title: generated.title || ch.title,
              content: generated.content,
              summary: generated.summary,
              visualPrompt: generated.visualPrompt ?? ch.visualPrompt,
              wordCount: generated.wordCount,
              updatedAt: new Date().toISOString(),
            }
          : ch,
      );
      setChapters(nextChapters);
      await handleSaveBook(nextChapters);
    } catch {
      setErrorMsg('Network error during chapter generation.');
    } finally {
      setAssisting(false);
    }
  };

  const handleAiAssist = async (customInstruction?: string) => {
    if (!aiEnabled || !activeChapter) return;
    const finalInstruction =
      (customInstruction ?? assistInstruction).trim() ||
      'Expand and refine this chapter with clear, engaging prose matching the book voice.';

    setAssisting(true);
    setErrorMsg(null);
    setPreviousContentBackup({
      chapterId: activeChapter.id,
      content: activeChapter.content,
    });

    const prevCh = activeIndex > 0 ? chapters[activeIndex - 1] : null;
    const nextCh = activeIndex + 1 < chapters.length ? chapters[activeIndex + 1] : null;

    try {
      const res = await apiFetch(`/api/books/${encodeURIComponent(book.id)}/chapters/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          chapterTitle: activeChapter.title,
          currentContent: activeChapter.content,
          instruction: finalInstruction,
          previousSummary: prevCh
            ? `${prevCh.title}: ${prevCh.summary || prevCh.content.slice(0, 260)}`
            : undefined,
          nextChapterTitle: nextCh?.title,
          provider: aiProvider,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'AI assistance failed.');
        return;
      }
      const nextChapters = chapters.map((ch, idx) =>
        idx === activeIndex
          ? { ...ch, content: data.content, updatedAt: new Date().toISOString() }
          : ch,
      );
      setChapters(nextChapters);
      if (!customInstruction) setAssistInstruction('');
      await handleSaveBook(nextChapters);
    } catch {
      setErrorMsg('Network error during AI chapter edit.');
    } finally {
      setAssisting(false);
    }
  };

  const handleRevertLastAi = () => {
    if (!previousContentBackup || !activeChapter) return;
    if (previousContentBackup.chapterId !== activeChapter.id) return;
    handleUpdateActiveChapter({ content: previousContentBackup.content });
    setPreviousContentBackup(null);
  };

  return (
    <div className="mx-auto max-w-[1120px] px-5 py-8 sm:px-8 sm:py-10">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E8E8] pb-5 dark:border-[#262628]">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#6B6B6B] transition-colors hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>{backLabel}</span>
          </button>

          <div
            role="group"
            aria-label="Workspace mode"
            className="inline-flex rounded-full border border-[#E8E8E8] bg-white p-0.5 dark:border-[#262628] dark:bg-[#141416]"
          >
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors ${
                viewMode === 'edit'
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                  : 'text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA]'
              }`}
            >
              <Edit3 className="h-3 w-3" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors ${
                viewMode === 'preview'
                  ? 'bg-[#0A0A0A] text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                  : 'text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA]'
              }`}
            >
              <BookOpen className="h-3 w-3" />
              <span>Book Preview</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="hidden tabular-nums text-[12px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA] sm:inline">
            {totalWords.toLocaleString()} words · ~{estReadingMinutes} min read
          </span>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as BookRecord['status'])}
            aria-label="Book status"
            className="h-9 cursor-pointer rounded-full border border-[#E8E8E8] bg-white px-3.5 text-[13px] font-medium text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
          >
            <option value="Draft">Draft</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              aria-expanded={exportMenuOpen}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E8E8] bg-white px-4 text-[13px] font-semibold text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {exportMenuOpen && (
              <div
                onMouseLeave={() => setExportMenuOpen(false)}
                className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-[#E8E8E8] bg-white p-1.5 shadow-[0_14px_32px_rgba(10,10,10,0.12)] dark:border-[#262628] dark:bg-[#141416]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportBookAsEpub(liveBook);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#0A0A0A] hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                >
                  <BookOpen className="h-4 w-4" />
                  <div>
                    <div className="font-semibold">EPUB (.epub)</div>
                    <div className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Kindle, Apple Books & Kobo
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    printBookAsPdf(liveBook);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#0A0A0A] hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                >
                  <Printer className="h-4 w-4" />
                  <div>
                    <div className="font-semibold">Print / Save PDF</div>
                    <div className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Typeset pages & Table of Contents
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportBookAsDocx(liveBook);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#0A0A0A] hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                >
                  <FileText className="h-4 w-4" />
                  <div>
                    <div className="font-semibold">Word (.docx)</div>
                    <div className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Microsoft Word & Google Docs
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportBookAsMarkdown(liveBook);
                  }}
                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-[#0A0A0A] hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
                >
                  <Download className="h-4 w-4" />
                  <div>
                    <div className="font-semibold">Markdown (.md)</div>
                    <div className="text-[11px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Clean plain-text manuscript
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSaveBook()}
            disabled={saving}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#0A0A0A] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : savedNotice ? (
              <Check className="h-3.5 w-3.5" />
            ) : null}
            <span>{saving ? 'Saving...' : savedNotice ?? 'Save Book'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px] font-medium text-[#991B1B] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F87171]"
        >
          {errorMsg}
        </div>
      )}

      {viewMode === 'preview' ? (
        <div className="mx-auto mt-8 max-w-[760px] space-y-10 rounded-[24px] border border-[#E8E8E8] bg-white px-7 py-10 shadow-[0_8px_30px_rgba(10,10,10,0.04)] dark:border-[#262628] dark:bg-[#141416] sm:px-14 sm:py-14">
          <div className="border-b border-[#E8E8E8] pb-8 text-center dark:border-[#262628]">
            <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-[#6B6B6B] dark:text-[#A1A1AA]">
              {book.bookType}
            </p>
            <h1 className="font-display mt-3 text-[32px] font-extrabold leading-[1.15] text-[#0A0A0A] dark:text-[#F5F5F5]">
              {title || 'Untitled Book'}
            </h1>
            {book.blueprint?.subtitle && (
              <p className="mt-2 text-[17px] text-[#4B4B4B] dark:text-[#A1A1AA]">
                {book.blueprint.subtitle}
              </p>
            )}
            {book.blueprint?.summary && (
              <p className="mx-auto mt-4 max-w-[540px] text-[14px] leading-[1.65] text-[#6B6B6B] dark:text-[#A1A1AA]">
                {book.blueprint.summary}
              </p>
            )}
          </div>

          <div className="border-b border-[#E8E8E8] pb-8 dark:border-[#262628]">
            <h2 className="font-display text-[15px] font-bold uppercase tracking-[0.06em] text-[#6B6B6B] dark:text-[#A1A1AA]">
              Table of Contents
            </h2>
            <ol className="mt-3 space-y-2">
              {chapters.map((ch, idx) => (
                <li key={ch.id} className="flex items-baseline justify-between gap-4 text-[14px]">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      setViewMode('edit');
                    }}
                    className="cursor-pointer text-left font-medium text-[#0A0A0A] hover:underline dark:text-[#F5F5F5]"
                  >
                    {idx + 1}. {ch.title}
                  </button>
                  <span className="tabular-nums text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {countWordsInText(ch.content || '')} words
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-12">
            {chapters.map((ch, idx) => (
              <article key={ch.id} className="border-b border-[#F0F0F0] pb-10 last:border-none dark:border-[#262628]">
                <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  Chapter {idx + 1}
                </p>
                <h2 className="font-display mt-1 text-[24px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {ch.title}
                </h2>
                {ch.visualPrompt && (
                  <div className="mt-4 rounded-xl border border-dashed border-[#D4D4D4] bg-[#FAFAFA] px-4 py-3 text-[13px] text-[#4B4B4B] dark:border-[#3F3F46] dark:bg-[#1A1A1D] dark:text-[#A1A1AA]">
                    <span className="font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      Illustration Note:
                    </span>{' '}
                    {ch.visualPrompt}
                  </div>
                )}
                <div
                  className="prose-preview mt-5 space-y-4 font-serif text-[16px] leading-[1.8] text-[#1A1A1A] dark:text-[#E5E5E5] [&_blockquote]:border-l-2 [&_blockquote]:border-[#CCCCCC] [&_blockquote]:pl-4 [&_blockquote]:italic [&_h3]:font-display [&_h3]:mt-6 [&_h3]:text-[18px] [&_h3]:font-bold [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
                  dangerouslySetInnerHTML={{
                    __html:
                      renderMarkdownToHtml(ch.content || '') ||
                      '<p class="italic text-[#8C8C8C]">Chapter draft is empty. Switch to Edit mode to write or generate this chapter.</p>',
                  }}
                />
              </article>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Book Title */}
          <div className="mt-6">
            <label
              htmlFor="editor-book-title"
              className="block text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
            >
              Book Title
            </label>
            <input
              id="editor-book-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="font-display mt-1.5 h-12 w-full rounded-xl border border-[#E8E8E8] bg-white px-4 text-[20px] font-bold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
            />
          </div>

          {/* Chapter Sidebar + Manuscript Workspace */}
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
            <aside className="rounded-[20px] border border-[#E8E8E8] bg-white p-4 dark:border-[#262628] dark:bg-[#141416]">
              <div className="flex items-center justify-between pb-3">
                <h2 className="font-display text-[14px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                  Chapters ({chapters.length})
                </h2>
                <button
                  type="button"
                  onClick={handleAddChapter}
                  className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-semibold text-[#0A0A0A] hover:underline dark:text-[#F5F5F5]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>

              <div className="space-y-1.5">
                {chapters.map((ch, idx) => {
                  const isSelected = idx === activeIndex;
                  const chWords = countWordsInText(ch.content || '');
                  return (
                    <div
                      key={ch.id}
                      className={`group flex items-center justify-between gap-1.5 rounded-xl px-3 py-2 transition-colors ${
                        isSelected
                          ? 'bg-[#F4F4F4] dark:bg-[#1E1E22]'
                          : 'hover:bg-[#FAFAFA] dark:hover:bg-[#1A1A1D]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <div
                          className={`truncate text-[13px] ${
                            isSelected
                              ? 'font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]'
                              : 'font-medium text-[#6B6B6B] dark:text-[#A1A1AA]'
                          }`}
                        >
                          {ch.title || `Chapter ${idx + 1}`}
                        </div>
                        <div className="mt-0.5 tabular-nums text-[11px] text-[#8C8C8C]">
                          {chWords > 0 ? `${chWords} words` : 'Empty draft'}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMoveChapter(idx, -1)}
                            aria-label={`Move ${ch.title} up`}
                            className="cursor-pointer rounded p-1 text-[#8C8C8C] hover:text-[#0A0A0A] dark:hover:text-[#F5F5F5]"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                        )}
                        {idx < chapters.length - 1 && (
                          <button
                            type="button"
                            onClick={() => handleMoveChapter(idx, 1)}
                            aria-label={`Move ${ch.title} down`}
                            className="cursor-pointer rounded p-1 text-[#8C8C8C] hover:text-[#0A0A0A] dark:hover:text-[#F5F5F5]"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        )}
                        {chapters.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveChapter(idx)}
                            aria-label={`Delete ${ch.title}`}
                            className="cursor-pointer rounded p-1 text-[#8C8C8C] hover:text-[#991B1B] dark:hover:text-[#F87171]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </aside>

            {activeChapter && (
              <div className="space-y-4 rounded-[20px] border border-[#E8E8E8] bg-white p-5 dark:border-[#262628] dark:bg-[#141416] sm:p-6">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="editor-chapter-title"
                      className="block text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
                    >
                      Chapter {activeIndex + 1} Title
                    </label>
                    <input
                      id="editor-chapter-title"
                      type="text"
                      value={activeChapter.title}
                      onChange={(e) => handleUpdateActiveChapter({ title: e.target.value })}
                      className="font-display mt-1.5 h-10 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[16px] font-bold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
                    />
                  </div>
                  <span className="tabular-nums text-[12px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {activeWords.toLocaleString()} words
                  </span>
                </div>

                {activeChapter.visualPrompt && (
                  <div className="rounded-xl border border-dashed border-[#D4D4D4] bg-[#FAFAFA] px-3.5 py-2.5 text-[12px] text-[#4B4B4B] dark:border-[#3F3F46] dark:bg-[#1A1A1D] dark:text-[#A1A1AA]">
                    <span className="font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      Illustration / Layout Note:
                    </span>{' '}
                    {activeChapter.visualPrompt}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="editor-chapter-content"
                    className="block text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
                  >
                    Manuscript Content
                  </label>
                  <textarea
                    id="editor-chapter-content"
                    rows={16}
                    value={activeChapter.content}
                    onChange={(e) => handleUpdateActiveChapter({ content: e.target.value })}
                    placeholder="Write manually or click Draft / Generate Chapter below to write with continuity context..."
                    className="mt-1.5 w-full resize-y rounded-xl border border-[#E8E8E8] bg-white p-4 text-[15px] leading-[1.7] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
                  />
                </div>

                {/* AI Chapter Continuity & Editorial Assistant */}
                <div className="space-y-3 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#1A1A1D]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      AI Editorial Assistant (Continuity-Aware)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {AI_QUICK_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={!aiEnabled || assisting}
                          onClick={() => handleAiAssist(preset.instruction)}
                          className="cursor-pointer rounded-full border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] disabled:opacity-50 dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
                        >
                          {preset.label}
                        </button>
                      ))}
                      {previousContentBackup &&
                        previousContentBackup.chapterId === activeChapter.id && (
                          <button
                            type="button"
                            onClick={handleRevertLastAi}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Undo AI Edit</span>
                          </button>
                        )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={assistInstruction}
                      onChange={(e) => setAssistInstruction(e.target.value)}
                      disabled={!aiEnabled || assisting}
                      placeholder={
                        aiEnabled
                          ? 'Custom revision instruction (e.g. Deepen dialogue, add checklist, simplify tone)...'
                          : 'AI generation is not configured'
                      }
                      className="h-10 flex-1 rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[13px] text-[#0A0A0A] placeholder:text-[#8C8C8C] focus:border-[#0A0A0A] focus:outline-none disabled:bg-[#F4F4F4] disabled:text-[#6B6B6B] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:disabled:bg-[#141416] dark:disabled:text-[#71717A]"
                    />
                    {bothAiEnabled && (
                      <select
                        value={aiProvider}
                        onChange={(e) =>
                          setAiProvider(e.target.value as 'auto' | 'gemini' | 'openai')
                        }
                        aria-label="Select AI provider"
                        className="h-10 cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3 text-[12px] font-semibold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                      >
                        <option value="auto">Auto (Dual AI)</option>
                        <option value="gemini">Gemini</option>
                        <option value="openai">OpenAI</option>
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        activeChapter.content.trim()
                          ? handleAiAssist()
                          : handleGenerateActiveChapter()
                      }
                      disabled={!aiEnabled || assisting}
                      className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:cursor-not-allowed disabled:bg-[#E8E8E8] disabled:text-[#6B6B6B] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5] dark:disabled:bg-[#262628] dark:disabled:text-[#71717A]"
                    >
                      {assisting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {!aiEnabled
                          ? 'AI generation is not configured'
                          : assisting
                            ? 'Writing...'
                            : activeChapter.content.trim()
                              ? 'Refine with AI'
                              : 'Draft Chapter with AI'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
