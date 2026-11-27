import { getServerEnv } from '../config/env.js';
import { resolveProviderValues } from '../integrationsStore.js';
import {
  buildChapterContinuityRecap,
  buildChapterUserPrompt,
  countWords,
  type BookBlueprint,
  type GeneratedBookPlan,
  type GeneratedChapterContent,
} from './bookEngine.js';

function sanitizeOpenAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'OpenAI generation failed.';
  return raw.replace(/sk-[0-9A-Za-z_-]{10,}/g, '[redacted]');
}

async function callOpenAiChat(params: {
  systemInstruction: string;
  userPrompt: string;
  jsonMode?: boolean;
}): Promise<string> {
  const { values, configStatus } = await resolveProviderValues('openai');
  if (configStatus !== 'enabled' || !values.apiKey) {
    throw new Error('AI generation is not configured');
  }

  const rawModel = (values.model || getServerEnv().openai.model || 'gpt-4o-mini').trim();
  const primaryModel = /\s/.test(rawModel) ? 'gpt-4o-mini' : rawModel;

  const sendCompletion = async (modelToUse: string) =>
    fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${values.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: modelToUse,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.userPrompt },
        ],
        ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });

  let res = await sendCompletion(primaryModel);
  if ((res.status === 400 || res.status === 404) && primaryModel !== 'gpt-4o-mini') {
    res = await sendCompletion('gpt-4o-mini');
  }

  if (!res.ok) {
    throw new Error(`OpenAI API returned HTTP ${res.status}.`);
  }

  const body = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = body.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('OpenAI returned empty content.');
  }
  return content;
}

export async function generateBookPlanWithOpenAI(
  prompt: string,
  templateName?: string | null,
  options?: {
    referenceContext?: string;
    targetAudience?: string;
    tone?: string;
    chapterCount?: number;
  },
): Promise<GeneratedBookPlan> {
  try {
    const requestedChapters =
      options?.chapterCount && options.chapterCount >= 3 && options.chapterCount <= 16
        ? options.chapterCount
        : null;

    const contextParts = [
      `Book idea prompt: ${prompt.trim()}`,
      templateName ? `Selected template style: ${templateName}` : '',
      options?.targetAudience ? `Preferred target audience: ${options.targetAudience}` : '',
      options?.tone ? `Preferred voice & tone: ${options.tone}` : '',
      requestedChapters ? `Requested chapter count: ${requestedChapters}` : '',
      options?.referenceContext
        ? `Uploaded reference material:\n${options.referenceContext.slice(0, 8000)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const raw = await callOpenAiChat({
      systemInstruction: `You are an award-winning senior book architect for Ebook AI. Respond with a valid JSON object containing:
- "title": string
- "subtitle": string
- "bookType": string
- "targetAudience": string
- "tone": string
- "writingStyle": string
- "summary": 2-3 sentence string
- "keyThemes": string[] (3-5 themes)
- "glossary": string[] (up to 6 recurring characters/terms/frameworks with short 1-line definitions)
- "coverConcept": { "headline": string, "blurb": string, "artDirection": string }
- "chapterBriefs": array of ${requestedChapters ?? '5 to 8'} objects: { "title": string, "objective": string, "keyPoints": string[], "visualPrompt": string }`,
      userPrompt: `Architect a complete editorial Book Bible and cohesive chapter-by-chapter blueprint for:\n\n${contextParts}`,
      jsonMode: true,
    });

    const parsed = JSON.parse(raw) as Partial<GeneratedBookPlan>;
    const rawBriefs = Array.isArray(parsed.chapterBriefs) ? parsed.chapterBriefs : [];
    const briefs =
      rawBriefs.length > 0
        ? rawBriefs.map((b, i) => ({
            title: b.title?.trim() || `Chapter ${i + 1}`,
            objective: b.objective?.trim() || 'Advance the core premise clearly.',
            keyPoints: Array.isArray(b.keyPoints)
              ? b.keyPoints.map((k) => String(k).trim()).filter(Boolean)
              : [],
            visualPrompt: b.visualPrompt?.trim() || undefined,
          }))
        : [
            {
              title: 'Chapter 1: Opening Premise & Foundation',
              objective: 'Introduce the core promise and orient the reader.',
              keyPoints: ['Core tension or problem', 'Reader transformation promise'],
            },
            {
              title: 'Chapter 2: Core Exploration & Principles',
              objective: 'Develop foundational concepts in depth.',
              keyPoints: ['Mental models', 'Real-world illustrations'],
            },
            {
              title: 'Chapter 3: Practical Application',
              objective: 'Translate principles into repeatable execution.',
              keyPoints: ['Step-by-step workflow', 'Common pitfalls'],
            },
            {
              title: 'Chapter 4: Mastery & Next Steps',
              objective: 'Synthesize key lessons into long-term momentum.',
              keyPoints: ['Integration plan', 'Closing takeaway'],
            },
          ];

    return {
      title: parsed.title?.trim() || prompt.slice(0, 56).trim() || 'Untitled Book',
      subtitle: parsed.subtitle?.trim() || '',
      bookType: parsed.bookType?.trim() || templateName || 'Ebook',
      targetAudience: parsed.targetAudience?.trim() || options?.targetAudience || 'General readers',
      tone: parsed.tone?.trim() || options?.tone || 'Clear, engaging, and authoritative',
      writingStyle: parsed.writingStyle?.trim() || 'Structured editorial prose',
      summary: parsed.summary?.trim() || '',
      keyThemes: Array.isArray(parsed.keyThemes)
        ? parsed.keyThemes.map((t) => String(t).trim()).filter(Boolean)
        : [],
      glossary: Array.isArray(parsed.glossary)
        ? parsed.glossary.map((g) => String(g).trim()).filter(Boolean)
        : [],
      coverConcept: {
        headline: parsed.coverConcept?.headline?.trim() || parsed.title?.trim() || 'Book Cover',
        blurb: parsed.coverConcept?.blurb?.trim() || parsed.summary?.trim() || '',
        artDirection:
          parsed.coverConcept?.artDirection?.trim() ||
          'Clean minimalist editorial composition with strong typography.',
      },
      chapters: briefs.map((b) => b.title),
      chapterBriefs: briefs,
    };
  } catch (err) {
    throw new Error(sanitizeOpenAiError(err));
  }
}

export async function generateSingleChapterWithOpenAI(params: {
  title: string;
  prompt: string;
  bookType: string;
  chapterIndex: number;
  chapterTitle: string;
  allChapterTitles: string[];
  blueprint?: Partial<BookBlueprint> | null;
  priorRecaps?: string[];
  nextChapterTitle?: string | null;
}): Promise<GeneratedChapterContent> {
  try {
    const userPrompt = buildChapterUserPrompt({
      title: params.title,
      prompt: params.prompt,
      bookType: params.bookType,
      chapterIndex: params.chapterIndex,
      totalChapters: params.allChapterTitles.length,
      chapterTitle: params.chapterTitle,
      allChapterTitles: params.allChapterTitles,
      blueprint: params.blueprint,
      priorRecaps: params.priorRecaps ?? [],
      nextChapterTitle: params.nextChapterTitle,
    });

    const raw = await callOpenAiChat({
      systemInstruction:
        'You are an acclaimed author and developmental editor writing for Ebook AI. Respond with valid JSON object {"title": string, "content": string, "summary": string, "visualPrompt": string}. Write rich, cohesive, publication-grade chapter prose in clean Markdown that builds on prior chapters without repeating them.',
      userPrompt,
      jsonMode: true,
    });

    const parsed = JSON.parse(raw) as {
      title?: string;
      content?: string;
      summary?: string;
      visualPrompt?: string;
    };
    const content = parsed.content?.trim() || '';
    if (!content) {
      throw new Error(`OpenAI returned empty content for "${params.chapterTitle}".`);
    }

    const finalTitle = parsed.title?.trim() || params.chapterTitle;
    return {
      title: finalTitle,
      content,
      summary: parsed.summary?.trim() || buildChapterContinuityRecap(finalTitle, content),
      visualPrompt: parsed.visualPrompt?.trim() || undefined,
      wordCount: countWords(content),
    };
  } catch (err) {
    throw new Error(sanitizeOpenAiError(err));
  }
}

export async function generateBookChaptersWithOpenAI(params: {
  title: string;
  prompt: string;
  bookType: string;
  chapterTitles: string[];
  blueprint?: Partial<BookBlueprint> | null;
}): Promise<GeneratedChapterContent[]> {
  const results: GeneratedChapterContent[] = [];
  const priorRecaps: string[] = [];

  for (let i = 0; i < params.chapterTitles.length; i++) {
    const chTitle = params.chapterTitles[i];
    const nextTitle =
      i + 1 < params.chapterTitles.length ? params.chapterTitles[i + 1] : null;

    const chapter = await generateSingleChapterWithOpenAI({
      title: params.title,
      prompt: params.prompt,
      bookType: params.bookType,
      chapterIndex: i,
      chapterTitle: chTitle,
      allChapterTitles: params.chapterTitles,
      blueprint: params.blueprint,
      priorRecaps,
      nextChapterTitle: nextTitle,
    });

    results.push(chapter);
    priorRecaps.push(`Ch ${i + 1} (${chapter.title}): ${chapter.summary}`);
  }

  return results;
}

export async function assistChapterEditWithOpenAI(params: {
  bookTitle: string;
  bookType?: string;
  chapterTitle: string;
  currentContent: string;
  instruction: string;
  previousSummary?: string;
  nextChapterTitle?: string;
  blueprint?: Partial<BookBlueprint> | null;
}): Promise<string> {
  try {
    const contextLines = [
      `Book Title: ${params.bookTitle}`,
      params.bookType ? `Book Type: ${params.bookType}` : '',
      params.blueprint?.tone ? `Voice & Tone: ${params.blueprint.tone}` : '',
      params.blueprint?.targetAudience ? `Target Audience: ${params.blueprint.targetAudience}` : '',
      params.previousSummary ? `Previous Chapter Context: ${params.previousSummary}` : '',
      `Target Chapter: ${params.chapterTitle}`,
      params.nextChapterTitle ? `Following Chapter: ${params.nextChapterTitle}` : '',
      `\nEditorial Instruction: ${params.instruction}`,
      `\nCurrent Chapter Content:\n${
        params.currentContent ||
        '(Empty chapter — write complete, cohesive prose from scratch fitting the book voice and outline.)'
      }`,
    ]
      .filter(Boolean)
      .join('\n');

    return await callOpenAiChat({
      systemInstruction:
        'You are a careful senior book editor. Return ONLY the updated chapter prose in clean Markdown with balanced paragraph spacing and subheadings where helpful. No markdown code fences or meta commentary.',
      userPrompt: contextLines,
      jsonMode: false,
    });
  } catch (err) {
    throw new Error(sanitizeOpenAiError(err));
  }
}
