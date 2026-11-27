import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Compass,
  Lightbulb,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { HERO_COPY } from '../../constants/copy';
import type {
  AppRoute,
  AttachedChatFile,
  BookBlueprint,
  BookCoverConcept,
  BookRecord,
  ChapterBrief,
  ChapterDepth,
  CreationMode,
  NavigateOptions,
} from '../../types';
import { track } from '../../utils/analytics';
import { apiFetch } from '../../utils/apiFetch';
import { claimPendingCreationForUser } from '../../utils/pendingCreation';
import { extractReferenceContext, fileToBase64 } from '../../utils/referenceFiles';
import { PromptChatbox } from '../PromptChatbox';
import { BookEditor } from './BookEditor';

interface CreateEbookPageProps {
  initialPrompt?: string;
  selectedTemplateName?: string | null;
  geminiEnabled: boolean;
  openaiEnabled: boolean;
  authenticated: boolean;
  userEmail: string | null;
  onClearSelectedTemplate?: () => void;
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
}

const EXAMPLE_IDEAS = [
  {
    category: "Children's Story",
    title: 'A bedtime adventure for ages 4–7',
    prompt:
      "Write a warm, soothing children's bedtime story about a brave little fox who helps a lost firefly find its family before sunrise, with gentle illustration notes for each spread.",
  },
  {
    category: 'Business Ebook',
    title: 'Launching an independent online store',
    prompt:
      'Create a practical business ebook on starting an online store from scratch—covering product validation, storefront design, pricing, launch checklists, and first-90-day marketing.',
  },
  {
    category: 'Colouring Book',
    title: 'Ocean animals line-art collection',
    prompt:
      'Design a 24-page colouring book of ocean animals including sea turtles, octopuses, whales, and coral reefs in clean, bold black-and-white line art.',
  },
  {
    category: 'Workbook',
    title: '30-day focused writing habit workbook',
    prompt:
      'Build a structured 30-day creative writing workbook with daily 15-minute prompts, reflection questions, weekly milestone reviews, and printable exercise pages.',
  },
  {
    category: 'Novel',
    title: 'Mystery set in a quiet coastal town',
    prompt:
      'Outline and write a 10-chapter atmospheric mystery novel about a bookbinder who discovers an unmarked ledger hidden inside a century-old coastal lighthouse.',
  },
  {
    category: 'Educational Book',
    title: 'Beginner guide to personal astronomy',
    prompt:
      'Write an approachable educational book introducing backyard stargazing, constellations by season, telescope basics, and simple observation logs for curious beginners.',
  },
  {
    category: 'Image-Only Book',
    title: 'Silent visual journey through seasons',
    prompt:
      'Plan a 20-page wordless picture book following a paper boat drifting through four seasons across quiet forests, rivers, and snowy towns.',
  },
];

const PICKER_QUESTIONS = [
  {
    id: 'purpose',
    question: '1. What is the book for?',
    options: [
      { value: 'entertain', label: 'Entertaining readers or telling a story' },
      { value: 'teach', label: 'Teaching a skill or explaining a topic' },
      { value: 'business', label: 'Sharing business expertise or a framework' },
      { value: 'creative', label: 'Hands-on exercises, journaling, or colouring' },
    ],
  },
  {
    id: 'audience',
    question: '2. Who will read it?',
    options: [
      { value: 'children', label: 'Children & families' },
      { value: 'professionals', label: 'Professionals & founders' },
      { value: 'students', label: 'Students & self-learners' },
      { value: 'general', label: 'General adult readers' },
    ],
  },
  {
    id: 'illustrations',
    question: '3. Do you want illustrations?',
    options: [
      { value: 'full', label: 'Yes — full chapter or page illustrations' },
      { value: 'lineart', label: 'Yes — black-and-white colouring line art' },
      { value: 'diagrams', label: 'Minimal diagrams or clean visual callouts' },
      { value: 'none', label: 'No — text-focused manuscript' },
    ],
  },
] as const;

const STUDIO_TOOLS = [
  'AI Writing and Editing',
  'AI Research Studio',
  'AI Cover Designer',
  'AI Page Designer',
  'AI Illustration Studio',
] as const;

type StudioTool = (typeof STUDIO_TOOLS)[number];

function buildGuidedRecommendation(answers: Record<string, string>) {
  const { purpose, audience, illustrations } = answers;

  if (illustrations === 'lineart') {
    return {
      bookType: 'Colouring Book',
      starterPrompt: `Create a themed colouring book designed for ${
        audience === 'children' ? 'children and families' : 'mindful adult colouring'
      }, featuring 24 clean black-and-white line-art pages with clear page titles and balanced margins.`,
    };
  }
  if (audience === 'children' || (purpose === 'entertain' && illustrations === 'full')) {
    return {
      bookType: "Children's Illustrated Book",
      starterPrompt:
        "Write an engaging illustrated children's story with memorable characters, rhythmic read-aloud pacing across 12 spreads, and clear scene descriptions for each illustration.",
    };
  }
  if (purpose === 'business' || audience === 'professionals') {
    return {
      bookType: 'Business Ebook',
      starterPrompt:
        'Create a clear, structured business ebook broken into actionable chapters, real-world frameworks, key takeaways, and a practical implementation checklist.',
    };
  }
  if (purpose === 'creative') {
    return {
      bookType: 'Workbook & Journal',
      starterPrompt:
        'Design a guided workbook with short introductory lessons, structured reflection prompts, and spacious exercise sections readers can complete step by step.',
    };
  }
  if (purpose === 'teach' || audience === 'students') {
    return {
      bookType: 'Educational Book',
      starterPrompt: `Write an accessible educational guide ${
        illustrations === 'diagrams' ? 'with helpful visual diagram prompts ' : ''
      }that breaks complex concepts into clear chapters, examples, and chapter-end review questions.`,
    };
  }
  return {
    bookType: 'Novel / Story Collection',
    starterPrompt:
      'Outline and write a compelling multi-chapter story with rich setting details, consistent character voices, and strong narrative pacing from Chapter 1 to the finale.',
  };
}

interface ProposedPlanState {
  savedBookId: string | null;
  assetsUploaded: boolean;
  title: string;
  subtitle: string;
  bookType: string;
  summary: string;
  targetAudience: string;
  tone: string;
  writingStyle: string;
  chapterDepth: ChapterDepth;
  trimSize: '6x9' | '8.5x11' | 'A4';
  keyThemes: string[];
  glossary: string[];
  referenceContext: string;
  coverConcept: BookCoverConcept;
  chapterBriefs: ChapterBrief[];
  prompt: string;
  files: AttachedChatFile[];
  template: string | null;
  chapters: string[];
  approved: boolean;
}

function buildBlueprintFromPlan(plan: ProposedPlanState): Partial<BookBlueprint> {
  return {
    subtitle: plan.subtitle,
    summary: plan.summary,
    targetAudience: plan.targetAudience,
    tone: plan.tone,
    writingStyle: plan.writingStyle,
    chapterDepth: plan.chapterDepth,
    trimSize: plan.trimSize,
    keyThemes: plan.keyThemes,
    glossary: plan.glossary,
    referenceContext: plan.referenceContext,
    coverConcept: plan.coverConcept,
    chapterBriefs: plan.chapters.map((title, idx) => ({
      title,
      objective: plan.chapterBriefs[idx]?.objective || '',
      keyPoints: plan.chapterBriefs[idx]?.keyPoints || [],
      visualPrompt: plan.chapterBriefs[idx]?.visualPrompt || '',
    })),
  };
}

export function CreateEbookPage({
  initialPrompt = '',
  selectedTemplateName = null,
  geminiEnabled,
  openaiEnabled,
  authenticated,
  userEmail,
  onClearSelectedTemplate,
  onNavigate,
}: CreateEbookPageProps) {
  const aiEnabled = geminiEnabled || openaiEnabled;
  const bothAiEnabled = geminiEnabled && openaiEnabled;
  const [aiProvider, setAiProvider] = useState<'auto' | 'gemini' | 'openai'>('auto');
  const [prompt, setPrompt] = useState(initialPrompt);
  const [mode, setMode] = useState<CreationMode>('Plan');
  const [attachedFiles, setAttachedFiles] = useState<AttachedChatFile[]>([]);
  const [reattachWarning, setReattachWarning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingBook, setIsGeneratingBook] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [proposedPlan, setProposedPlan] = useState<ProposedPlanState | null>(null);
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null);
  const [activeStudioTool, setActiveStudioTool] = useState<StudioTool>(STUDIO_TOOLS[0]);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);

  const [examplesOpen, setExamplesOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerStep, setPickerStep] = useState(0);
  const [pickerAnswers, setPickerAnswers] = useState<Record<string, string>>({});

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Claim any pending creation saved before authentication
  useEffect(() => {
    let active = true;
    claimPendingCreationForUser(userEmail ?? 'session').then((claimed) => {
      if (!active || !claimed) return;
      if (claimed.record.prompt) {
        setPrompt(claimed.record.prompt);
      }
      setMode(claimed.record.mode);
      if (claimed.attachments.length > 0) {
        setAttachedFiles(claimed.attachments);
      }
      if (claimed.needsFileReattach) {
        setReattachWarning(true);
      }
    });
    return () => {
      active = false;
    };
  }, [userEmail]);

  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      setProposedPlan(null);
      setEditingBook(null);
      setErrorNotice(null);
    }
  }, [initialPrompt]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExamplesOpen(false);
        setPickerOpen(false);
      }
    };
    if (examplesOpen || pickerOpen) {
      document.addEventListener('keydown', handleEsc);
      return () => document.removeEventListener('keydown', handleEsc);
    }
  }, [examplesOpen, pickerOpen]);

  const handleSubmit = async (submittedText: string, files: AttachedChatFile[]) => {
    if (isSubmitting) return;

    if (!authenticated) {
      setErrorNotice('Please log in before creating or saving a book plan.');
      return;
    }

    if (mode === 'Build' && (!proposedPlan || !proposedPlan.approved)) {
      setErrorNotice('Switch to Plan mode first to review and approve your Book Plan.');
      return;
    }

    setErrorNotice(null);
    setSaveSuccessNotice(null);
    setIsSubmitting(true);

    try {
      const referenceContext = files.length > 0 ? await extractReferenceContext(files) : '';

      const res = await apiFetch('/api/books/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          prompt: submittedText,
          templateName: selectedTemplateName,
          referenceContext,
          provider: aiProvider,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorNotice(data.error || 'Unable to create book plan.');
        return;
      }

      track('book_plan_created', { aiConfigured: Boolean(data.aiConfigured) });

      const planChapters: string[] = Array.isArray(data.plan?.chapters)
        ? data.plan.chapters
        : [];
      const planBriefs: ChapterBrief[] = Array.isArray(data.plan?.chapterBriefs)
        ? data.plan.chapterBriefs
        : planChapters.map((title: string) => ({
            title,
            objective: '',
            keyPoints: [],
          }));

      const resolvedBookType = String(data.plan?.bookType || 'Ebook');
      const defaultTrimSize: '6x9' | '8.5x11' | 'A4' = /colouring|coloring|workbook|children/i.test(
        resolvedBookType,
      )
        ? '8.5x11'
        : '6x9';

      setProposedPlan({
        savedBookId: null,
        assetsUploaded: false,
        title: String(data.plan?.title || 'Untitled Book'),
        subtitle: String(data.plan?.subtitle || ''),
        bookType: resolvedBookType,
        summary: String(data.plan?.summary || ''),
        targetAudience: String(data.plan?.targetAudience || 'General readers'),
        tone: String(data.plan?.tone || 'Clear & engaging'),
        writingStyle: String(data.plan?.writingStyle || 'Structured editorial prose'),
        chapterDepth: 'standard',
        trimSize: defaultTrimSize,
        keyThemes: Array.isArray(data.plan?.keyThemes) ? data.plan.keyThemes : [],
        glossary: Array.isArray(data.plan?.glossary) ? data.plan.glossary : [],
        referenceContext,
        coverConcept: data.plan?.coverConcept ?? {
          headline: String(data.plan?.title || 'Untitled Book'),
          blurb: String(data.plan?.summary || ''),
          artDirection: 'Minimalist typographic cover on clean white background.',
        },
        chapterBriefs: planBriefs,
        prompt: submittedText,
        files,
        template: selectedTemplateName,
        chapters: planChapters,
        approved: false,
      });
    } catch {
      setErrorNotice('Network error while creating book plan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const uploadAttachedFilesForBook = async (
    bookId: string,
    files: AttachedChatFile[],
  ): Promise<boolean> => {
    const uploadable = files.filter((f) => f.file && f.file.size <= 4 * 1024 * 1024);
    if (uploadable.length === 0) return true;

    for (const item of uploadable) {
      if (!item.file) continue;
      try {
        const base64Data = await fileToBase64(item.file);
        await apiFetch(`/api/books/${encodeURIComponent(bookId)}/assets`, {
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
        // Non-blocking: reference context is already persisted in blueprint
      }
    }
    return true;
  };

  const persistBookRecord = async (plan: ProposedPlanState): Promise<BookRecord | null> => {
    if (!authenticated) {
      setErrorNotice('Please log in to save your book.');
      return null;
    }

    const blueprint = buildBlueprintFromPlan(plan);

    if (plan.savedBookId) {
      const res = await apiFetch(`/api/books/${encodeURIComponent(plan.savedBookId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          title: plan.title.trim() || 'Untitled Book',
          prompt: plan.prompt,
          bookType: plan.bookType,
          planChapters: plan.chapters,
          planApproved: plan.approved,
          blueprint,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update saved book.');
      }
      if (!plan.assetsUploaded && plan.files.length > 0) {
        await uploadAttachedFilesForBook(plan.savedBookId, plan.files);
      }
      return data.book as BookRecord;
    }

    const res = await apiFetch('/api/books', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        title: plan.title.trim() || 'Untitled Book',
        prompt: plan.prompt,
        bookType: plan.bookType,
        planChapters: plan.chapters,
        planApproved: plan.approved,
        blueprint,
        chapters: plan.chapters.map((chTitle, idx) => ({
          id: `ch-${idx + 1}`,
          title: chTitle,
          content: '',
          brief: plan.chapterBriefs[idx]?.objective || '',
          visualPrompt: plan.chapterBriefs[idx]?.visualPrompt || '',
          wordCount: 0,
          updatedAt: new Date().toISOString(),
        })),
        status: 'Draft',
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to save book.');
    }
    const createdBook = data.book as BookRecord;
    if (plan.files.length > 0) {
      await uploadAttachedFilesForBook(createdBook.id, plan.files);
    }
    return createdBook;
  };

  const handleSaveDraft = async (openInEditor = false) => {
    if (!proposedPlan) return;
    setIsSavingDraft(true);
    setErrorNotice(null);
    setSaveSuccessNotice(null);

    try {
      const saved = await persistBookRecord(proposedPlan);
      if (!saved) return;
      setProposedPlan({ ...proposedPlan, savedBookId: saved.id, assetsUploaded: true });
      track('book_saved', { status: saved.status });
      if (openInEditor) {
        setEditingBook(saved);
      } else {
        setSaveSuccessNotice('Draft blueprint and chapters saved to My Books.');
      }
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Unable to save draft.');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleApprovePlan = async () => {
    if (!proposedPlan) return;
    const approvedPlan: ProposedPlanState = { ...proposedPlan, approved: true };
    setProposedPlan(approvedPlan);
    setMode('Build');
    setErrorNotice(null);

    if (authenticated) {
      try {
        const saved = await persistBookRecord(approvedPlan);
        if (saved) {
          setProposedPlan({ ...approvedPlan, savedBookId: saved.id, assetsUploaded: true });
        }
      } catch {
        // Keep approved state locally if save fails transiently
      }
    }
  };

  const handleGenerateBook = async () => {
    if (!proposedPlan) return;
    if (!aiEnabled) {
      setErrorNotice('AI generation is not configured');
      return;
    }
    if (!authenticated) {
      onNavigate('/login');
      return;
    }

    setIsGeneratingBook(true);
    setErrorNotice(null);
    setSaveSuccessNotice(null);

    try {
      const approvedPlan: ProposedPlanState = { ...proposedPlan, approved: true };
      const saved = await persistBookRecord(approvedPlan);
      if (!saved) return;

      const blueprint = buildBlueprintFromPlan(approvedPlan);

      const res = await apiFetch(`/api/books/${encodeURIComponent(saved.id)}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          provider: aiProvider,
          blueprint,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorNotice(data.error || 'Unable to generate book chapters.');
        return;
      }

      track('book_generated', { bookType: saved.bookType });
      setProposedPlan({ ...approvedPlan, savedBookId: saved.id, assetsUploaded: true });
      setEditingBook(data.book as BookRecord);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Network error during book generation.');
    } finally {
      setIsGeneratingBook(false);
    }
  };

  const handleChapterChange = (idx: number, nextTitle: string) => {
    if (!proposedPlan) return;
    const nextChapters = [...proposedPlan.chapters];
    nextChapters[idx] = nextTitle;
    const nextBriefs = [...proposedPlan.chapterBriefs];
    nextBriefs[idx] = {
      ...(nextBriefs[idx] ?? { title: nextTitle, objective: '', keyPoints: [] }),
      title: nextTitle,
    };
    setProposedPlan({
      ...proposedPlan,
      chapters: nextChapters,
      chapterBriefs: nextBriefs,
      approved: false,
    });
  };

  const handleChapterBriefChange = (
    idx: number,
    field: 'objective' | 'visualPrompt',
    value: string,
  ) => {
    if (!proposedPlan) return;
    const nextBriefs = [...proposedPlan.chapterBriefs];
    const existing = nextBriefs[idx] ?? {
      title: proposedPlan.chapters[idx] || `Chapter ${idx + 1}`,
      objective: '',
      keyPoints: [],
    };
    nextBriefs[idx] = { ...existing, [field]: value };
    setProposedPlan({ ...proposedPlan, chapterBriefs: nextBriefs, approved: false });
  };

  const handleMoveChapter = (idx: number, direction: -1 | 1) => {
    if (!proposedPlan) return;
    const target = idx + direction;
    if (target < 0 || target >= proposedPlan.chapters.length) return;
    const nextChapters = [...proposedPlan.chapters];
    const nextBriefs = [...proposedPlan.chapterBriefs];
    [nextChapters[idx], nextChapters[target]] = [nextChapters[target], nextChapters[idx]];
    [nextBriefs[idx], nextBriefs[target]] = [nextBriefs[target], nextBriefs[idx]];
    setProposedPlan({
      ...proposedPlan,
      chapters: nextChapters,
      chapterBriefs: nextBriefs,
      approved: false,
    });
  };

  const handleAddChapter = () => {
    if (!proposedPlan) return;
    const nextNum = proposedPlan.chapters.length + 1;
    const nextTitle = `Chapter ${nextNum}: New Section`;
    setProposedPlan({
      ...proposedPlan,
      chapters: [...proposedPlan.chapters, nextTitle],
      chapterBriefs: [
        ...proposedPlan.chapterBriefs,
        { title: nextTitle, objective: '', keyPoints: [] },
      ],
      approved: false,
    });
  };

  const handleRemoveChapter = (idx: number) => {
    if (!proposedPlan || proposedPlan.chapters.length <= 1) return;
    setProposedPlan({
      ...proposedPlan,
      chapters: proposedPlan.chapters.filter((_, i) => i !== idx),
      chapterBriefs: proposedPlan.chapterBriefs.filter((_, i) => i !== idx),
      approved: false,
    });
  };

  const handleSelectExample = (examplePrompt: string) => {
    setPrompt(examplePrompt);
    setExamplesOpen(false);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const openPicker = () => {
    setPickerStep(0);
    setPickerAnswers({});
    setPickerOpen(true);
  };

  const handleSelectPickerOption = (questionId: string, value: string) => {
    const nextAnswers = { ...pickerAnswers, [questionId]: value };
    setPickerAnswers(nextAnswers);
    if (pickerStep < PICKER_QUESTIONS.length - 1) {
      setPickerStep((prev) => prev + 1);
    } else {
      setPickerStep(PICKER_QUESTIONS.length);
    }
  };

  const recommendation =
    pickerStep >= PICKER_QUESTIONS.length ? buildGuidedRecommendation(pickerAnswers) : null;

  const applyGuidedPrompt = () => {
    if (!recommendation) return;
    setPrompt(recommendation.starterPrompt);
    setPickerOpen(false);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  if (editingBook) {
    return (
      <BookEditor
        book={editingBook}
        geminiEnabled={geminiEnabled}
        openaiEnabled={openaiEnabled}
        backLabel="Back to Book Plan"
        onBack={() => setEditingBook(null)}
        onBookUpdated={(updated) => setEditingBook(updated)}
      />
    );
  }

  return (
    <div className="mx-auto flex min-h-full max-w-[840px] flex-col justify-center px-5 py-12 sm:px-8 sm:py-16">
      {proposedPlan ? (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => {
              setProposedPlan(null);
              setErrorNotice(null);
              setSaveSuccessNotice(null);
            }}
            className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#6B6B6B] transition-colors hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Back to prompt</span>
          </button>

          <div className="rounded-[20px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416] sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] pb-5 dark:border-[#262628]">
              <div>
                <h1 className="font-display text-[24px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
                  Book Blueprint & Plan
                </h1>
                <p className="mt-1 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  Shape your Book Bible, chapter objectives, and studio settings before generating chapters in sequence.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    proposedPlan.approved
                      ? 'bg-[#0A0A0A] dark:bg-[#F5F5F5]'
                      : 'border border-[#6B6B6B] dark:border-[#A1A1AA]'
                  }`}
                  aria-hidden="true"
                />
                <span>{proposedPlan.approved ? 'Plan Approved' : 'Draft Plan'}</span>
              </span>
            </div>

            {/* Book Title, Subtitle & Summary */}
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="plan-book-title"
                  className="block text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
                >
                  Working Book Title
                </label>
                <input
                  id="plan-book-title"
                  type="text"
                  value={proposedPlan.title}
                  onChange={(e) =>
                    setProposedPlan({ ...proposedPlan, title: e.target.value, approved: false })
                  }
                  className="font-display mt-1.5 h-11 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[16px] font-bold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
                />
              </div>

              <div>
                <label
                  htmlFor="plan-book-subtitle"
                  className="block text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
                >
                  Subtitle (optional)
                </label>
                <input
                  id="plan-book-subtitle"
                  type="text"
                  value={proposedPlan.subtitle}
                  onChange={(e) =>
                    setProposedPlan({ ...proposedPlan, subtitle: e.target.value, approved: false })
                  }
                  placeholder="A concise subtitle for the cover & title page"
                  className="mt-1.5 h-10 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
                />
              </div>

              <div>
                <label
                  htmlFor="plan-book-type"
                  className="block text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
                >
                  Book Format / Genre
                </label>
                <input
                  id="plan-book-type"
                  type="text"
                  value={proposedPlan.bookType}
                  onChange={(e) =>
                    setProposedPlan({ ...proposedPlan, bookType: e.target.value, approved: false })
                  }
                  className="mt-1.5 h-10 w-full rounded-xl border border-[#E8E8E8] bg-white px-3.5 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="plan-book-summary"
                  className="block text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]"
                >
                  Premise & Reader Promise
                </label>
                <textarea
                  id="plan-book-summary"
                  rows={2}
                  value={proposedPlan.summary}
                  onChange={(e) =>
                    setProposedPlan({ ...proposedPlan, summary: e.target.value, approved: false })
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] px-3.5 py-2.5 text-[13px] leading-[1.6] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
                />
              </div>
            </div>

            {/* Editable Chapter Outline with Objectives & Reordering */}
            <div className="mt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    Editable Chapter Outline ({proposedPlan.chapters.length})
                  </p>
                  <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    Each chapter is generated sequentially with memory of preceding chapters.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddChapter}
                  className="inline-flex cursor-pointer items-center gap-1 text-[13px] font-medium text-[#0A0A0A] hover:underline dark:text-[#F5F5F5]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add chapter</span>
                </button>
              </div>

              <div className="mt-3 space-y-2.5">
                {proposedPlan.chapters.map((chapter, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#E8E8E8] bg-[#FAFAFA]/60 p-3 dark:border-[#262628] dark:bg-[#0B0B0C]/60"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-6 shrink-0 text-center text-[12px] font-semibold tabular-nums text-[#6B6B6B] dark:text-[#A1A1AA]">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={chapter}
                        onChange={(e) => handleChapterChange(idx, e.target.value)}
                        aria-label={`Chapter ${idx + 1} title`}
                        className="h-9 flex-1 rounded-lg border border-[#E8E8E8] bg-white px-3 text-[13px] font-medium text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5] dark:focus:border-[#F5F5F5]"
                      />
                      <button
                        type="button"
                        onClick={() => handleMoveChapter(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move chapter ${idx + 1} up`}
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[#E8E8E8] bg-white text-[#6B6B6B] transition-colors hover:border-[#0A0A0A] hover:text-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#262628] dark:bg-[#141416] dark:text-[#A1A1AA]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveChapter(idx, 1)}
                        disabled={idx === proposedPlan.chapters.length - 1}
                        aria-label={`Move chapter ${idx + 1} down`}
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[#E8E8E8] bg-white text-[#6B6B6B] transition-colors hover:border-[#0A0A0A] hover:text-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#262628] dark:bg-[#141416] dark:text-[#A1A1AA]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      {proposedPlan.chapters.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveChapter(idx)}
                          aria-label={`Remove chapter ${idx + 1}`}
                          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[#E8E8E8] bg-white text-[#6B6B6B] transition-colors hover:border-[#991B1B] hover:text-[#991B1B] dark:border-[#262628] dark:bg-[#141416] dark:text-[#A1A1AA] dark:hover:border-[#F87171] dark:hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-2 pl-8">
                      <input
                        type="text"
                        value={proposedPlan.chapterBriefs[idx]?.objective ?? ''}
                        onChange={(e) =>
                          handleChapterBriefChange(idx, 'objective', e.target.value)
                        }
                        placeholder="Chapter objective or key scene beats..."
                        aria-label={`Chapter ${idx + 1} objective`}
                        className="h-8 w-full rounded-lg border border-[#E8E8E8] bg-white px-2.5 text-[12px] text-[#6B6B6B] focus:border-[#0A0A0A] focus:text-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#141416] dark:text-[#A1A1AA] dark:focus:text-[#F5F5F5]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive Creative Studios Panel */}
            <div className="mt-7 border-t border-[#E8E8E8] pt-6 dark:border-[#262628]">
              <div className="flex items-center gap-2">
                <Wrench
                  className="h-4 w-4 text-[#0A0A0A] dark:text-[#F5F5F5]"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <p className="text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                  Creative Studios
                </p>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {STUDIO_TOOLS.map((tool) => {
                  const isActive = activeStudioTool === tool;
                  return (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => setActiveStudioTool(tool)}
                      className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-[12px] transition-colors ${
                        isActive
                          ? 'border-[#0A0A0A] bg-[#0A0A0A] font-semibold text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                          : 'border-[#E8E8E8] bg-white font-medium text-[#6B6B6B] hover:border-[#0A0A0A] hover:text-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#A1A1AA] dark:hover:border-[#F5F5F5] dark:hover:text-[#F5F5F5]'
                      }`}
                    >
                      {tool}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#1A1A1D]">
                {activeStudioTool === 'AI Writing and Editing' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Target Audience
                      </label>
                      <input
                        type="text"
                        value={proposedPlan.targetAudience}
                        onChange={(e) =>
                          setProposedPlan({ ...proposedPlan, targetAudience: e.target.value })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-[#E8E8E8] bg-white px-3 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Narrative Tone
                      </label>
                      <input
                        type="text"
                        value={proposedPlan.tone}
                        onChange={(e) =>
                          setProposedPlan({ ...proposedPlan, tone: e.target.value })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-[#E8E8E8] bg-white px-3 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Writing Style
                      </label>
                      <input
                        type="text"
                        value={proposedPlan.writingStyle}
                        onChange={(e) =>
                          setProposedPlan({ ...proposedPlan, writingStyle: e.target.value })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-[#E8E8E8] bg-white px-3 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Chapter Length Depth
                      </label>
                      <div className="mt-1 flex gap-1.5">
                        {(
                          [
                            { id: 'concise', label: 'Concise' },
                            { id: 'standard', label: 'Standard' },
                            { id: 'deep', label: 'Deep' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setProposedPlan({ ...proposedPlan, chapterDepth: opt.id })
                            }
                            className={`h-9 flex-1 cursor-pointer rounded-lg border text-[12px] font-semibold transition-colors ${
                              proposedPlan.chapterDepth === opt.id
                                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                                : 'border-[#E8E8E8] bg-white text-[#6B6B6B] hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeStudioTool === 'AI Research Studio' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Key Themes (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={proposedPlan.keyThemes.join(', ')}
                          onChange={(e) =>
                            setProposedPlan({
                              ...proposedPlan,
                              keyThemes: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="clarity, resilience, craftsmanship"
                          className="mt-1 h-9 w-full rounded-lg border border-[#E8E8E8] bg-white px-3 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Canonical Terms & Names
                        </label>
                        <input
                          type="text"
                          value={proposedPlan.glossary.join(', ')}
                          onChange={(e) =>
                            setProposedPlan({
                              ...proposedPlan,
                              glossary: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          placeholder="Names, acronyms, concepts locked across chapters"
                          className="mt-1 h-9 w-full rounded-lg border border-[#E8E8E8] bg-white px-3 text-[13px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Reference Notes & Uploaded Source Material
                      </label>
                      <textarea
                        rows={3}
                        value={proposedPlan.referenceContext}
                        onChange={(e) =>
                          setProposedPlan({ ...proposedPlan, referenceContext: e.target.value })
                        }
                        placeholder="Paste research notes, outlines, or character bios here to ground every chapter..."
                        className="mt-1 w-full rounded-lg border border-[#E8E8E8] bg-white p-2.5 text-[12px] leading-[1.55] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                      />
                    </div>
                  </div>
                )}

                {activeStudioTool === 'AI Cover Designer' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Cover Headline
                      </label>
                      <input
                        type="text"
                        value={proposedPlan.coverConcept.headline}
                        onChange={(e) =>
                          setProposedPlan({
                            ...proposedPlan,
                            coverConcept: {
                              ...proposedPlan.coverConcept,
                              headline: e.target.value,
                            },
                          })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-[#E8E8E8] bg-white px-3 text-[13px] font-semibold text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Back-Cover Blurb
                      </label>
                      <textarea
                        rows={2}
                        value={proposedPlan.coverConcept.blurb}
                        onChange={(e) =>
                          setProposedPlan({
                            ...proposedPlan,
                            coverConcept: { ...proposedPlan.coverConcept, blurb: e.target.value },
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-[#E8E8E8] bg-white p-2.5 text-[12px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#6B6B6B] dark:text-[#A1A1AA]">
                        Visual Art Direction
                      </label>
                      <input
                        type="text"
                        value={proposedPlan.coverConcept.artDirection}
                        onChange={(e) =>
                          setProposedPlan({
                            ...proposedPlan,
                            coverConcept: {
                              ...proposedPlan.coverConcept,
                              artDirection: e.target.value,
                            },
                          })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-[#E8E8E8] bg-white px-3 text-[12px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5]"
                      />
                    </div>
                  </div>
                )}

                {activeStudioTool === 'AI Page Designer' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[12px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Print & Reader Trim Size
                        </p>
                        <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                          Used for Print-PDF margins, running headers, and export formatting.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {(['6x9', '8.5x11', 'A4'] as const).map((size) => (
                          <button
                            key={size}
                            type="button"
                            onClick={() => setProposedPlan({ ...proposedPlan, trimSize: size })}
                            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition-colors ${
                              proposedPlan.trimSize === size
                                ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                                : 'border-[#E8E8E8] bg-white text-[#6B6B6B] hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {size}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-[12px] tabular-nums text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Planned scope: {proposedPlan.chapters.length} chapters · Target{' '}
                      {proposedPlan.chapterDepth === 'deep'
                        ? '~1,400–2,000'
                        : proposedPlan.chapterDepth === 'concise'
                          ? '~500–800'
                          : '~900–1,300'}{' '}
                      words per chapter · Exports to EPUB 3, Print PDF, Word (.docx), and Markdown.
                    </p>
                  </div>
                )}

                {activeStudioTool === 'AI Illustration Studio' && (
                  <div className="space-y-2.5">
                    <p className="text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Optional art or diagram cue per chapter, saved alongside your manuscript:
                    </p>
                    {proposedPlan.chapters.map((chTitle, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 sm:items-center">
                        <span className="truncate text-[12px] font-medium text-[#0A0A0A] dark:text-[#F5F5F5]">
                          {chTitle}
                        </span>
                        <input
                          type="text"
                          value={proposedPlan.chapterBriefs[idx]?.visualPrompt ?? ''}
                          onChange={(e) =>
                            handleChapterBriefChange(idx, 'visualPrompt', e.target.value)
                          }
                          placeholder="Visual scene or diagram note..."
                          className="h-8 rounded-lg border border-[#E8E8E8] bg-white px-2.5 text-[12px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] sm:col-span-2"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {bothAiEnabled && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E8E8] pt-4 dark:border-[#262628]">
                  <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                    AI Provider
                  </p>
                  <div
                    role="group"
                    aria-label="AI Provider"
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
                className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#1A1A1D]"
              >
                <p className="text-[13px] font-semibold text-[#991B1B] dark:text-[#F87171]">
                  {errorNotice}
                </p>
              </div>
            )}

            {saveSuccessNotice && (
              <div className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 text-[13px] font-medium text-[#0A0A0A] dark:border-[#262628] dark:bg-[#1A1A1D] dark:text-[#F5F5F5]">
                {saveSuccessNotice}
              </div>
            )}

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E8E8] pt-6 dark:border-[#262628]">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSaveDraft(false)}
                  disabled={isSavingDraft || isGeneratingBook}
                  className="cursor-pointer rounded-full border border-[#E8E8E8] bg-white px-4 py-2 text-[13px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] disabled:opacity-50 dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
                >
                  {isSavingDraft ? 'Saving...' : 'Save Draft'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveDraft(true)}
                  disabled={isSavingDraft || isGeneratingBook}
                  className="cursor-pointer rounded-full border border-[#E8E8E8] bg-white px-4 py-2 text-[13px] font-semibold text-[#0A0A0A] hover:border-[#0A0A0A] disabled:opacity-50 dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
                >
                  Open Editor
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!proposedPlan.approved ? (
                  <button
                    type="button"
                    onClick={handleApprovePlan}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-6 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
                  >
                    <Check className="h-4 w-4" strokeWidth={2.2} />
                    <span>Approve Plan</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleGenerateBook}
                    disabled={!aiEnabled || isGeneratingBook}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-6 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#262626] disabled:cursor-not-allowed disabled:bg-[#E8E8E8] disabled:text-[#6B6B6B] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5] dark:disabled:bg-[#262628] dark:disabled:text-[#71717A]"
                  >
                    {isGeneratingBook ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" strokeWidth={2} />
                    )}
                    <span>
                      {!aiEnabled
                        ? 'AI generation is not configured'
                        : isGeneratingBook
                          ? 'Writing Chapters Sequentially...'
                          : 'Generate Full Book'}
                    </span>
                    {aiEnabled && !isGeneratingBook && (
                      <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div>
          <div className="text-center">
            <h1 className="font-display mx-auto max-w-[720px] text-[2rem] font-extrabold leading-[1.1] tracking-[-0.03em] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[2.75rem] lg:text-[3.125rem]">
              {HERO_COPY.heading}
            </h1>
            <p className="mx-auto mt-4 max-w-[520px] text-[16px] leading-[1.6] text-[#6B6B6B] dark:text-[#A1A1AA] sm:text-[17px]">
              {HERO_COPY.subheading}
            </p>
          </div>

          {!authenticated && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px] text-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F5F5F5]">
              <span>Log in to generate plans, save books, and edit chapters.</span>
              <button
                type="button"
                onClick={() => onNavigate('/login', { promptDraft: prompt })}
                className="cursor-pointer rounded-full bg-[#0A0A0A] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
              >
                Log In
              </button>
            </div>
          )}

          {reattachWarning && (
            <div
              role="alert"
              className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] px-4 py-3 text-[13px] font-medium text-[#991B1B] dark:border-[#262628] dark:bg-[#141416] dark:text-[#F87171]"
            >
              Some files attached before login could not be preserved locally. Please re-attach them using the + button below.
            </div>
          )}

          {errorNotice && (
            <div
              role="alert"
              className="mt-6 rounded-2xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 text-left dark:border-[#262628] dark:bg-[#141416]"
            >
              <p className="text-[13px] font-semibold text-[#991B1B] dark:text-[#F87171]">
                {errorNotice}
              </p>
            </div>
          )}

          <div className="mt-9">
            <PromptChatbox
              value={prompt}
              onChange={setPrompt}
              onSubmit={handleSubmit}
              placeholder={HERO_COPY.chatPlaceholder}
              minRows={4}
              maxLength={2000}
              autoGrow
              isSubmitting={isSubmitting}
              textareaRef={textareaRef}
              files={attachedFiles}
              onFilesChange={setAttachedFiles}
              selectedTemplateBadge={selectedTemplateName}
              onClearTemplateBadge={onClearSelectedTemplate}
              mode={mode}
              onModeChange={(nextMode) => {
                setMode(nextMode);
                setErrorNotice(null);
              }}
              planApproved={false}
            />
          </div>

          {/* Two Text Actions Below the Chatbox */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-7 gap-y-3">
            <button
              type="button"
              onClick={() => setExamplesOpen(true)}
              className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#0A0A0A] underline-offset-4 transition-colors hover:text-[#6B6B6B] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A] dark:text-[#F5F5F5] dark:hover:text-[#A1A1AA]"
            >
              <Lightbulb
                className="h-4 w-4 text-[#0A0A0A] dark:text-[#F5F5F5]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>Need inspiration? See examples.</span>
            </button>

            <button
              type="button"
              onClick={openPicker}
              className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#0A0A0A] underline-offset-4 transition-colors hover:text-[#6B6B6B] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A] dark:text-[#F5F5F5] dark:hover:text-[#A1A1AA]"
            >
              <Compass
                className="h-4 w-4 text-[#0A0A0A] dark:text-[#F5F5F5]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>Not sure? Help me pick.</span>
            </button>
          </div>
        </div>
      )}

      {/* Examples Modal */}
      {examplesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="examples-dialog-title"
          onClick={() => setExamplesOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-[680px] flex-col rounded-[20px] border border-[#E8E8E8] bg-white shadow-[0_20px_50px_rgba(10,10,10,0.14)] dark:border-[#262628] dark:bg-[#141416]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E8E8] px-6 py-5 dark:border-[#262628]">
              <div>
                <h2
                  id="examples-dialog-title"
                  className="font-display text-[20px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]"
                >
                  Book Prompt Examples
                </h2>
                <p className="mt-1 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  Select any example below to fill the chatbox and customize it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExamplesOpen(false)}
                aria-label="Close examples"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#6B6B6B] transition-colors hover:bg-[#F4F4F4] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E22] dark:hover:text-[#F5F5F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 overflow-y-auto p-6 sm:grid-cols-2">
              {EXAMPLE_IDEAS.map((item) => (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => handleSelectExample(item.prompt)}
                  className="cursor-pointer rounded-2xl border border-[#E8E8E8] bg-white p-4 text-left transition-all duration-150 hover:border-[#0A0A0A] hover:bg-[#FAFAFA] dark:border-[#262628] dark:bg-[#0B0B0C] dark:hover:border-[#F5F5F5] dark:hover:bg-[#1A1A1D]"
                >
                  <span className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {item.category}
                  </span>
                  <p className="font-display mt-1 text-[15px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    {item.title}
                  </p>
                  <p className="mt-2 line-clamp-3 text-[13px] leading-[1.55] text-[#6B6B6B] dark:text-[#A1A1AA]">
                    {item.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Guided 3-Question Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="picker-dialog-title"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-[540px] rounded-[20px] border border-[#E8E8E8] bg-white p-6 shadow-[0_20px_50px_rgba(10,10,10,0.14)] dark:border-[#262628] dark:bg-[#141416] sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E8E8] pb-4 dark:border-[#262628]">
              <div>
                <h2
                  id="picker-dialog-title"
                  className="font-display text-[20px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]"
                >
                  Help Me Pick a Book Type
                </h2>
                <p className="mt-1 text-[13px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {pickerStep < PICKER_QUESTIONS.length
                    ? `Question ${pickerStep + 1} of ${PICKER_QUESTIONS.length}`
                    : 'Recommended starter'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close guided picker"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#6B6B6B] transition-colors hover:bg-[#F4F4F4] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E22] dark:hover:text-[#F5F5F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pickerStep < PICKER_QUESTIONS.length ? (
              <div className="mt-5">
                <h3 className="font-display text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {PICKER_QUESTIONS[pickerStep].question}
                </h3>
                <div className="mt-4 space-y-2.5">
                  {PICKER_QUESTIONS[pickerStep].options.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() =>
                        handleSelectPickerOption(
                          PICKER_QUESTIONS[pickerStep].id,
                          option.value,
                        )
                      }
                      className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[#E8E8E8] bg-white px-4 py-3 text-left text-[14px] font-medium text-[#0A0A0A] transition-colors hover:border-[#0A0A0A] hover:bg-[#FAFAFA] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5] dark:hover:bg-[#1A1A1D]"
                    >
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>

                {pickerStep > 0 && (
                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={() => setPickerStep((prev) => prev - 1)}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Previous question</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              recommendation && (
                <div className="mt-5">
                  <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                    Suggested Book Type
                  </p>
                  <h3 className="font-display mt-1 text-[20px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                    {recommendation.bookType}
                  </h3>
                  <div className="mt-4 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#1A1A1D]">
                    <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                      Starter Prompt
                    </p>
                    <p className="mt-1.5 text-[14px] leading-[1.6] text-[#0A0A0A] dark:text-[#F5F5F5]">
                      {recommendation.starterPrompt}
                    </p>
                  </div>
                  <div className="mt-6 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setPickerStep(0)}
                      className="cursor-pointer text-[13px] font-medium text-[#6B6B6B] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
                    >
                      Start over
                    </button>
                    <button
                      type="button"
                      onClick={applyGuidedPrompt}
                      className="cursor-pointer rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
                    >
                      Use Starter Prompt
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
