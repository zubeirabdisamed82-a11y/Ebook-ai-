export type ChapterDepth = 'concise' | 'standard' | 'deep';

export interface ChapterBrief {
  title: string;
  objective: string;
  keyPoints: string[];
  visualPrompt?: string;
}

export interface BookCoverConcept {
  headline: string;
  blurb: string;
  artDirection: string;
}

export interface BookBlueprint {
  subtitle: string;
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
}

export interface GeneratedBookPlan {
  title: string;
  subtitle: string;
  bookType: string;
  targetAudience: string;
  tone: string;
  writingStyle: string;
  summary: string;
  keyThemes: string[];
  glossary: string[];
  coverConcept: BookCoverConcept;
  chapters: string[];
  chapterBriefs: ChapterBrief[];
}

export interface GeneratedChapterContent {
  title: string;
  content: string;
  summary: string;
  visualPrompt?: string;
  wordCount: number;
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

/**
 * Extracts a concise continuity recap from a finished chapter without requiring
 * an extra LLM roundtrip, capturing opening premise, key concepts, and closing transition.
 */
export function buildChapterContinuityRecap(title: string, content: string): string {
  const paragraphs = content
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return `${title}: (Outlined)`;
  }
  const opening = paragraphs[0].slice(0, 260);
  const closing =
    paragraphs.length > 1 ? paragraphs[paragraphs.length - 1].slice(0, 260) : '';
  return [
    `Chapter "${title}":`,
    `Opened with: ${opening}`,
    closing ? `Ended with: ${closing}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function getGenreWritingDirectives(bookType: string, depth: ChapterDepth): {
  wordTarget: string;
  structureRule: string;
} {
  const lower = bookType.toLowerCase();

  if (lower.includes('colouring') || lower.includes('coloring')) {
    return {
      wordTarget: '180-320 words per chapter/section covering themed colouring spreads',
      structureRule:
        'Organize into clear numbered spreads (Page A, Page B, etc.). For each spread include: Title, Bold Clean Black-and-White Line-Art Prompt (high contrast, zero shading, open regions for colouring), Composition Notes, and Short Caption.',
    };
  }

  if (lower.includes("children") || lower.includes('picture') || lower.includes('image-only')) {
    const wordTarget =
      depth === 'concise'
        ? '180-300 words of rhythmic read-aloud story + spread notes'
        : depth === 'deep'
          ? '450-650 words of rich illustrated story + spread notes'
          : '280-450 words of read-aloud story + spread notes';
    return {
      wordTarget,
      structureRule:
        'Use warm, rhythmic read-aloud pacing, sensory details, and memorable dialogue. Include 1-2 dedicated [Illustration Note: ...] blocks describing cohesive characters and setting continuity.',
    };
  }

  if (lower.includes('workbook') || lower.includes('journal')) {
    const wordTarget =
      depth === 'concise'
        ? '400-600 words'
        : depth === 'deep'
          ? '950-1300 words'
          : '650-900 words';
    return {
      wordTarget,
      structureRule:
        'Structure with: 1) Short Teaching Concept (`### Concept`), 2) Worked Example (`### Example`), 3) Step-by-Step Guided Exercises (`### Reflection & Practice`) with numbered prompts and checkboxes (`- [ ]`).',
    };
  }

  if (lower.includes('novel') || lower.includes('fiction') || lower.includes('mystery') || lower.includes('story')) {
    const wordTarget =
      depth === 'concise'
        ? '550-750 words'
        : depth === 'deep'
          ? '1200-1600 words'
          : '800-1150 words';
    return {
      wordTarget,
      structureRule:
        'Write immersive literary scenes (show-don\'t-tell), natural character dialogue, grounded sensory details, escalating narrative tension, and a compelling closing hook into the next chapter. Do NOT use textbook bullet checklists.',
    };
  }

  // Default: Non-Fiction / Business / Educational / Ebook
  const wordTarget =
    depth === 'concise'
      ? '500-700 words'
      : depth === 'deep'
        ? '1100-1500 words'
        : '750-1050 words';
  return {
    wordTarget,
    structureRule:
      'Use clean editorial structure with 2-4 subheadings (`### ...`), vivid real-world scenarios or case examples, clear explanation of mechanisms/why-it-matters, and conclude with `### Key Takeaways` (3 concise bullets). Never repeat generic filler or re-introduce topics already covered earlier.',
  };
}

export function buildChapterUserPrompt(params: {
  title: string;
  prompt: string;
  bookType: string;
  chapterIndex: number;
  totalChapters: number;
  chapterTitle: string;
  allChapterTitles: string[];
  blueprint?: Partial<BookBlueprint> | null;
  priorRecaps: string[];
  nextChapterTitle?: string | null;
}): string {
  const brief = params.blueprint?.chapterBriefs?.[params.chapterIndex];
  const depth: ChapterDepth = params.blueprint?.chapterDepth ?? 'standard';
  const { wordTarget, structureRule } = getGenreWritingDirectives(params.bookType, depth);

  const outlineList = params.allChapterTitles
    .map((t, idx) => `${idx === params.chapterIndex ? '>>> CURRENT: ' : ''}${idx + 1}. ${t}`)
    .join('\n');

  const lines: string[] = [
    `Book Title: ${params.title}`,
    params.blueprint?.subtitle ? `Subtitle: ${params.blueprint.subtitle}` : '',
    `Book Category / Type: ${params.bookType}`,
    params.blueprint?.targetAudience ? `Target Audience: ${params.blueprint.targetAudience}` : '',
    params.blueprint?.tone ? `Voice & Tone: ${params.blueprint.tone}` : '',
    params.blueprint?.writingStyle ? `Writing Style: ${params.blueprint.writingStyle}` : '',
    params.blueprint?.summary ? `Premise Summary: ${params.blueprint.summary}` : '',
    params.blueprint?.keyThemes?.length
      ? `Core Themes to Weave Throughout: ${params.blueprint.keyThemes.join(' | ')}`
      : '',
    params.blueprint?.glossary?.length
      ? `Characters / Terms / Frameworks Canon (stay 100% consistent): ${params.blueprint.glossary.join(' | ')}`
      : '',
    `Original Author Request: ${params.prompt}`,
    params.blueprint?.referenceContext
      ? `\nAuthor Reference Material (ground facts, names, and notes accurately in this):\n${params.blueprint.referenceContext.slice(0, 6000)}`
      : '',
    `\nFull Book Outline (${params.totalChapters} chapters):\n${outlineList}`,
    params.priorRecaps.length > 0
      ? `\nContinuity Memory From Previous Chapters (build directly on this without repeating it):\n${params.priorRecaps.slice(-4).join('\n')}`
      : '\nThis is the opening chapter—hook the reader immediately and establish voice, stakes, and promise.',
    `\nNOW WRITE CHAPTER ${params.chapterIndex + 1} OF ${params.totalChapters}: "${params.chapterTitle}"`,
    brief?.objective ? `Chapter Objective: ${brief.objective}` : '',
    brief?.keyPoints?.length ? `Required Key Beats / Points:\n- ${brief.keyPoints.join('\n- ')}` : '',
    brief?.visualPrompt ? `Planned Visual Direction: ${brief.visualPrompt}` : '',
    params.nextChapterTitle
      ? `Bridge smoothly at the end toward Chapter ${params.chapterIndex + 2}: "${params.nextChapterTitle}".`
      : 'This is the final chapter—deliver a rewarding synthesis and memorable conclusion.',
    `\nTarget Length: ${wordTarget}.`,
    `Formatting & Craft Rubric: ${structureRule}`,
    'Do NOT repeat the chapter title as the top heading inside `content` (the reader renders chapter headers automatically). Write polished Markdown prose.',
  ];

  return lines.filter(Boolean).join('\n');
}
