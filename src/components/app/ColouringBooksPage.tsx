import { useState } from 'react';
import { ArrowRight, BookOpen, Download, Loader2, Sparkles } from 'lucide-react';
import type {
  AppRoute,
  AttachedChatFile,
  BookBlueprint,
  BookRecord,
  ChapterBrief,
  NavigateOptions,
} from '../../types';
import { track } from '../../utils/analytics';
import { apiFetch } from '../../utils/apiFetch';
import { printBookAsPdf } from '../../utils/bookExport';
import { extractReferenceContext, fileToBase64 } from '../../utils/referenceFiles';
import { PromptChatbox } from '../PromptChatbox';
import { BookEditor } from './BookEditor';

interface ColouringBooksPageProps {
  authenticated: boolean;
  geminiEnabled: boolean;
  openaiEnabled: boolean;
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
}

const PAGE_COUNTS = [12, 24, 36, 48] as const;
const THEMES = [
  'Animals',
  'Ocean Life',
  'Nature & Botanical',
  'Space & Vehicles',
  'Patterns & Mandalas',
  'Fantasy',
] as const;
const LINE_STYLES = ['Bold & Simple', 'Classic Clean Outlines', 'Detailed Intricate'] as const;

export function ColouringBooksPage({
  authenticated,
  geminiEnabled,
  openaiEnabled,
  onNavigate,
}: ColouringBooksPageProps) {
  const aiEnabled = geminiEnabled || openaiEnabled;
  const bothAiEnabled = geminiEnabled && openaiEnabled;
  const [aiProvider, setAiProvider] = useState<'auto' | 'gemini' | 'openai'>('auto');

  const [prompt, setPrompt] = useState('');
  const [files, setFiles] = useState<AttachedChatFile[]>([]);
  const [pageCount, setPageCount] = useState<number>(12);
  const [theme, setTheme] = useState<string>('Animals');
  const [lineStyle, setLineStyle] = useState<string>('Classic Clean Outlines');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [createdBook, setCreatedBook] = useState<BookRecord | null>(null);
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null);

  const handleSubmit = async (submittedText: string, submittedFiles: AttachedChatFile[]) => {
    if (isSubmitting) return;

    if (!authenticated) {
      setErrorNotice('Please log in to create and save your colouring book.');
      return;
    }

    setIsSubmitting(true);
    setErrorNotice(null);
    setStatusMessage('Planning colouring page sequence...');

    try {
      const description = submittedText.trim() || `${theme} illustrations`;
      const sectionCount = pageCount <= 12 ? pageCount : 12;
      const platesPerSection = Math.round(pageCount / sectionCount);
      const enrichedPrompt =
        platesPerSection > 1
          ? `Design a ${pageCount}-page "${theme}" colouring book in ${lineStyle} black-and-white line art, organized into ${sectionCount} cohesive themed sections (${platesPerSection} colouring plates per section). Subject focus: ${description}. Include crisp black-and-white line-art plate descriptions and generous print margins.`
          : `Design a ${pageCount}-page "${theme}" colouring book in ${lineStyle} black-and-white line art. Subject focus: ${description}. Each page needs a distinct illustration scene title, crisp black-and-white line-art composition cues, foreground/background balance, and generous print margins.`;
      const referenceContext =
        submittedFiles.length > 0 ? await extractReferenceContext(submittedFiles) : '';

      const planRes = await apiFetch('/api/books/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          prompt: enrichedPrompt,
          templateName: 'Colouring Book',
          referenceContext,
          targetAudience: lineStyle.includes('Bold')
            ? 'Young children (bold easy-to-colour shapes)'
            : 'All ages & mindful colouring',
          tone: `${lineStyle} black-and-white line art`,
          chapterCount: sectionCount,
          provider: aiProvider,
        }),
      });
      const planData = await planRes.json();
      if (!planRes.ok) {
        setErrorNotice(planData.error || 'Unable to plan colouring book.');
        setStatusMessage(null);
        return;
      }

      const rawChapters: string[] = Array.isArray(planData.plan?.chapters)
        ? planData.plan.chapters
        : [];
      const pageTitles = Array.from({ length: sectionCount }, (_, i) =>
        rawChapters[i]
          ? rawChapters[i]
          : platesPerSection > 1
            ? `Section ${i + 1}: ${theme} Plates ${i * platesPerSection + 1}–${(i + 1) * platesPerSection}`
            : `Page ${i + 1}: ${theme} Scene ${i + 1}`,
      );
      const rawBriefs: ChapterBrief[] = Array.isArray(planData.plan?.chapterBriefs)
        ? planData.plan.chapterBriefs
        : [];

      const blueprint: Partial<BookBlueprint> = {
        subtitle: `${pageCount}-Page ${theme} Edition · ${lineStyle}`,
        summary: String(planData.plan?.summary || enrichedPrompt),
        targetAudience: String(planData.plan?.targetAudience || 'Colouring enthusiasts'),
        tone: lineStyle,
        writingStyle: 'Clean monochrome black-and-white printable colouring plate specs',
        chapterDepth: 'concise',
        trimSize: '8.5x11',
        keyThemes: [theme, lineStyle],
        glossary: [],
        referenceContext,
        coverConcept: planData.plan?.coverConcept ?? {
          headline: String(planData.plan?.title || `${theme} Colouring Book`),
          blurb: `A curated ${pageCount}-page ${theme.toLowerCase()} colouring collection in ${lineStyle.toLowerCase()} line art.`,
          artDirection: `${lineStyle} monochrome cover frame with crisp white background.`,
        },
        chapterBriefs: pageTitles.map((title, idx) => ({
          title,
          objective:
            rawBriefs[idx]?.objective ||
            `Black-and-white ${lineStyle.toLowerCase()} colouring plate featuring ${theme.toLowerCase()}.`,
          keyPoints: rawBriefs[idx]?.keyPoints || [],
          visualPrompt: `${lineStyle}, clean monochrome black ink line art on pure white background, no grayscale shading: ${title}`,
        })),
      };

      setStatusMessage('Saving colouring book workspace...');
      const createRes = await apiFetch('/api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          title: String(planData.plan?.title || `${theme} Colouring Book`),
          prompt: enrichedPrompt,
          bookType: 'Colouring Book',
          planChapters: pageTitles,
          planApproved: true,
          blueprint,
          chapters: pageTitles.map((title, idx) => ({
            id: `page-${idx + 1}`,
            title,
            content: blueprint.chapterBriefs?.[idx]?.objective || '',
            brief: blueprint.chapterBriefs?.[idx]?.objective || '',
            visualPrompt: blueprint.chapterBriefs?.[idx]?.visualPrompt || '',
            wordCount: 0,
            updatedAt: new Date().toISOString(),
          })),
          status: 'Draft',
        }),
      });
      const createData = await createRes.json();
      if (!createRes.ok) {
        setErrorNotice(createData.error || 'Failed to save colouring book.');
        setStatusMessage(null);
        return;
      }

      let savedBook = createData.book as BookRecord;

      // Upload attached reference files to Supabase Storage if present
      for (const item of submittedFiles) {
        if (!item.file || item.file.size > 4 * 1024 * 1024) continue;
        try {
          const base64Data = await fileToBase64(item.file);
          await apiFetch(`/api/books/${encodeURIComponent(savedBook.id)}/assets`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              fileName: item.name,
              mimeType: item.file.type || 'application/octet-stream',
              base64Data,
            }),
          });
        } catch {
          // Non-blocking asset upload
        }
      }

      // Generate rich plate specifications when an AI provider is enabled
      if (aiEnabled) {
        setStatusMessage(
          `Generating ${pageCount} cohesive ${lineStyle.toLowerCase()} colouring plate specifications...`,
        );
        const genRes = await apiFetch(`/api/books/${encodeURIComponent(savedBook.id)}/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ provider: aiProvider, blueprint }),
        });
        const genData = await genRes.json();
        if (genRes.ok && genData.book) {
          savedBook = genData.book as BookRecord;
          track('book_generated', { bookType: 'Colouring Book', pageCount });
          setStatusMessage(
            `Created "${savedBook.title}" with ${savedBook.chapters.length} printable colouring page specs.`,
          );
        } else {
          setStatusMessage(
            `Saved "${savedBook.title}" draft with ${savedBook.chapters.length} page slots. Open Book Editor to finish plates.`,
          );
          if (genData.error) setErrorNotice(genData.error);
        }
      } else {
        setStatusMessage(
          `Saved "${savedBook.title}" with ${savedBook.chapters.length} structured page slots. Configure an AI key to auto-generate plate prompts.`,
        );
      }

      setCreatedBook(savedBook);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Unable to create colouring book.');
      setStatusMessage(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (editingBook) {
    return (
      <BookEditor
        book={editingBook}
        geminiEnabled={geminiEnabled}
        openaiEnabled={openaiEnabled}
        backLabel="Back to Colouring Books"
        onBack={() => setEditingBook(null)}
        onBookUpdated={(updated) => {
          setEditingBook(updated);
          setCreatedBook(updated);
        }}
      />
    );
  }

  const previewSlots = createdBook?.chapters?.length
    ? createdBook.chapters
    : Array.from({ length: Math.min(pageCount, 12) }).map((_, idx) => ({
        id: `preview-${idx + 1}`,
        title: `Page ${idx + 1}`,
        content: '',
        visualPrompt: '',
      }));

  return (
    <div className="mx-auto max-w-[960px] px-5 py-10 sm:px-8 sm:py-12">
      <header className="border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
          Colouring Books
        </h1>
        <p className="mt-1.5 text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
          Plan themed black-and-white line-art colouring books with consistent page layouts.
        </p>
      </header>

      {!authenticated && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px] text-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]">
          <span>Log in to generate and save colouring books to My Books.</span>
          <button
            type="button"
            onClick={() => onNavigate('/login', { promptDraft: prompt })}
            className="cursor-pointer rounded-full bg-[#0A0A0A] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
          >
            Log In
          </button>
        </div>
      )}

      {/* Shared Chatbox */}
      <div className="mt-8">
        <PromptChatbox
          value={prompt}
          onChange={setPrompt}
          onSubmit={handleSubmit}
          placeholder="Describe the colouring book you want to create..."
          minRows={3}
          maxLength={2000}
          autoGrow
          isSubmitting={isSubmitting}
          files={files}
          onFilesChange={setFiles}
        />
      </div>

      {/* Options: Page Count, Theme, Line-Art Style */}
      <div className="mt-6 rounded-[20px] border border-[#E8E8E8] bg-white p-5 dark:border-[#262628] dark:bg-[#141416]">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="colouring-page-count"
              className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
            >
              Page Count
            </label>
            <select
              id="colouring-page-count"
              value={pageCount}
              onChange={(e) => setPageCount(Number(e.target.value))}
              className="mt-2 h-10 w-full cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
            >
              {PAGE_COUNTS.map((count) => (
                <option key={count} value={count}>
                  {count} pages
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="colouring-theme"
              className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
            >
              Theme
            </label>
            <select
              id="colouring-theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              className="mt-2 h-10 w-full cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
            >
              {THEMES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="colouring-line-style"
              className="block text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]"
            >
              Line-Art Style
            </label>
            <select
              id="colouring-line-style"
              value={lineStyle}
              onChange={(e) => setLineStyle(e.target.value)}
              className="mt-2 h-10 w-full cursor-pointer rounded-xl border border-[#E8E8E8] bg-white px-3 text-[14px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
            >
              {LINE_STYLES.map((style) => (
                <option key={style} value={style}>
                  {style}
                </option>
              ))}
            </select>
          </div>
        </div>

        {bothAiEnabled && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E8E8] pt-4 dark:border-[#262628]">
            <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
              AI Provider
            </p>
            <div
              role="group"
              aria-label="Colouring book AI provider"
              className="inline-flex rounded-lg border border-[#E8E8E8] bg-white p-0.5 dark:border-[#262628] dark:bg-[#0B0B0C]"
            >
              {(
                [
                  { id: 'auto', label: 'Auto (Dual AI)' },
                  { id: 'gemini', label: 'Gemini' },
                  { id: 'openai', label: 'OpenAI' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAiProvider(opt.id)}
                  className={`cursor-pointer rounded-md px-3 py-1 text-[12px] transition-colors ${
                    aiProvider === opt.id
                      ? 'bg-[#0A0A0A] font-semibold text-white dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                      : 'font-medium text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {errorNotice && (
        <div
          role="alert"
          className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-5 py-4 text-[13px] font-semibold text-[#991B1B] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F87171]"
        >
          {errorNotice}
        </div>
      )}

      {statusMessage && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-5 py-4 dark:border-[#262628] dark:bg-[#141416]">
          <div className="flex items-center gap-2.5 text-[14px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0" />
            )}
            <span>{statusMessage}</span>
          </div>

          {createdBook && !isSubmitting && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => printBookAsPdf(createdBook)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E8E8E8] bg-white px-4 py-1.5 text-[12px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Print / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingBook(createdBook)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#0A0A0A] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Open Book Editor</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Page-Grid Preview Area */}
      <section className="mt-10" aria-label="Colouring page layout preview">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-[18px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
            {createdBook ? `${createdBook.title} — Page Plates` : 'Page Grid Preview'}
          </h2>
          <p className="tabular-nums text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            {createdBook ? createdBook.chapters.length : pageCount} pages · {theme} · {lineStyle}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {previewSlots.map((slot, idx) => (
            <div
              key={slot.id || idx}
              onClick={createdBook ? () => setEditingBook(createdBook) : undefined}
              className={`flex aspect-[3/4] flex-col justify-between rounded-2xl border border-[#E8E8E8] bg-white p-4 dark:border-[#262628] dark:bg-[#141416] ${
                createdBook
                  ? 'cursor-pointer transition-colors hover:border-[#0A0A0A] dark:hover:border-[#F5F5F5]'
                  : ''
              }`}
            >
              <span className="tabular-nums text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                Page {idx + 1}
              </span>
              {createdBook ? (
                <div className="my-2 flex-1 overflow-hidden">
                  <p className="font-display line-clamp-2 text-[13px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    {slot.title}
                  </p>
                  <p className="mt-1.5 line-clamp-4 text-[11px] leading-[1.45] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {slot.visualPrompt || slot.content || 'Plate specification ready.'}
                  </p>
                </div>
              ) : (
                <div className="flex flex-1 items-center justify-center">
                  <div className="h-16 w-16 rounded-full border border-dashed border-[#D4D4D4] dark:border-[#3F3F46]" />
                </div>
              )}
              <span className="truncate text-[11px] font-medium text-[#6B6B6B] dark:text-[#A1A1AA]">
                {createdBook ? 'Click to edit plate' : 'Awaiting generation'}
              </span>
            </div>
          ))}
        </div>

        {!createdBook && pageCount > 12 && (
          <p className="mt-4 tabular-nums text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
            Showing first 12 of {pageCount} page slots.
          </p>
        )}
      </section>
    </div>
  );
}
