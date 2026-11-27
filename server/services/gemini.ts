import { GoogleGenAI, Type } from '@google/genai';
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

export type { GeneratedBookPlan, GeneratedChapterContent };

function sanitizeGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Gemini generation failed.';
  return raw.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]');
}

/**
 * Lazily instantiates GoogleGenAI only when Gemini is enabled.
 */
async function getLazyGeminiClient(): Promise<{ ai: GoogleGenAI; model: string }> {
  const { values, configStatus } = await resolveProviderValues('gemini');
  if (configStatus !== 'enabled' || !values.apiKey) {
    throw new Error('AI generation is not configured');
  }

  const ai = new GoogleGenAI({
    apiKey: values.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const model = values.model || getServerEnv().gemini.model;
  return { ai, model };
}

export async function generateBookPlanWithGemini(
  prompt: string,
  templateName?: string | null,
  options?: {
    referenceContext?: string;
    targetAudience?: string;
    tone?: string;
    chapterCount?: number;
  },
): Promise<GeneratedBookPlan> {
  const { ai, model } = await getLazyGeminiClient();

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

    const response = await ai.models.generateContent({
      model,
      contents: `Architect a complete editorial Book Bible and chapter-by-chapter blueprint for the following book request.\n\n${contextParts}`,
      config: {
        systemInstruction:
          'You are an award-winning senior book architect for Ebook AI. Produce a deeply cohesive book blueprint with compelling chapter progression where every chapter clearly advances the previous one. Return valid structured JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Compelling publication-ready book title' },
            subtitle: { type: Type.STRING, description: 'Clear subtitle framing the reader promise' },
            bookType: { type: Type.STRING, description: 'Category (e.g. Business Ebook, Children\'s Illustrated Book, Colouring Book, Workbook, Fiction Novel, Educational Book)' },
            targetAudience: { type: Type.STRING, description: 'Specific target reader profile' },
            tone: { type: Type.STRING, description: 'Voice and emotional tone' },
            writingStyle: { type: Type.STRING, description: 'Pacing and formatting approach' },
            summary: { type: Type.STRING, description: '2-3 sentence editorial premise and transformation' },
            keyThemes: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 to 5 unifying themes or motifs carried from Chapter 1 to the end',
            },
            glossary: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Up to 6 recurring characters, core concepts, or named frameworks with brief 1-line definitions',
            },
            coverConcept: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                blurb: { type: Type.STRING },
                artDirection: { type: Type.STRING },
              },
              required: ['headline', 'blurb', 'artDirection'],
            },
            chapterBriefs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  objective: { type: Type.STRING },
                  keyPoints: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  visualPrompt: { type: Type.STRING },
                },
                required: ['title', 'objective', 'keyPoints'],
              },
              description: requestedChapters
                ? `Ordered list of ${requestedChapters} detailed chapter briefs`
                : 'Ordered list of 5 to 8 detailed chapter briefs',
            },
          },
          required: [
            'title',
            'subtitle',
            'bookType',
            'targetAudience',
            'tone',
            'writingStyle',
            'summary',
            'keyThemes',
            'glossary',
            'coverConcept',
            'chapterBriefs',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<GeneratedBookPlan>;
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
    throw new Error(sanitizeGeminiError(err));
  }
}

export async function generateSingleChapterWithGemini(params: {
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
  const { ai, model } = await getLazyGeminiClient();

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

    const response = await ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction:
          'You are an acclaimed author and developmental editor writing for Ebook AI. Write rich, cohesive, publication-grade chapter prose that builds seamlessly on prior chapters without fluff or repetition. Return valid JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            content: {
              type: Type.STRING,
              description: 'Full polished Markdown prose for this chapter',
            },
            summary: {
              type: Type.STRING,
              description: '2-sentence continuity recap of events/concepts introduced in this chapter',
            },
            visualPrompt: {
              type: Type.STRING,
              description: 'Matching illustration or page layout note for this chapter',
            },
          },
          required: ['title', 'content', 'summary'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      title?: string;
      content?: string;
      summary?: string;
      visualPrompt?: string;
    };

    const content = parsed.content?.trim() || '';
    if (!content) {
      throw new Error(`Gemini returned empty content for "${params.chapterTitle}".`);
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
    throw new Error(sanitizeGeminiError(err));
  }
}

/**
 * Generates every chapter sequentially so Chapter N builds with full continuity awareness
 * of Chapters 1..(N-1) — delivering consistent narrative arcs, terminology, and depth.
 */
export async function generateBookChaptersWithGemini(params: {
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

    const chapter = await generateSingleChapterWithGemini({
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

export async function assistChapterEditWithGemini(params: {
  bookTitle: string;
  bookType?: string;
  chapterTitle: string;
  currentContent: string;
  instruction: string;
  previousSummary?: string;
  nextChapterTitle?: string;
  blueprint?: Partial<BookBlueprint> | null;
}): Promise<string> {
  const { ai, model } = await getLazyGeminiClient();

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

    const response = await ai.models.generateContent({
      model,
      contents: contextLines,
      config: {
        systemInstruction:
          'You are a careful senior book editor. Return ONLY the updated chapter prose in clean Markdown with balanced paragraph spacing and subheadings where helpful. Do not wrap output in code fences or add meta commentary.',
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Gemini returned empty text for this chapter.');
    }
    return text;
  } catch (err) {
    throw new Error(sanitizeGeminiError(err));
  }
}
