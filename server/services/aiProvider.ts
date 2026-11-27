import { resolveProviderValues } from '../integrationsStore.js';
import type {
  BookBlueprint,
  GeneratedBookPlan,
  GeneratedChapterContent,
} from './bookEngine.js';
import {
  assistChapterEditWithGemini,
  generateBookChaptersWithGemini,
  generateBookPlanWithGemini,
  generateSingleChapterWithGemini,
} from './gemini.js';
import {
  assistChapterEditWithOpenAI,
  generateBookChaptersWithOpenAI,
  generateBookPlanWithOpenAI,
  generateSingleChapterWithOpenAI,
} from './openai.js';

export type AiProviderChoice = 'auto' | 'gemini' | 'openai';
export type ActiveAiProvider = 'gemini' | 'openai';

export async function getAvailableAiProviders(): Promise<{
  gemini: boolean;
  openai: boolean;
  any: boolean;
}> {
  const [gem, oai] = await Promise.all([
    resolveProviderValues('gemini'),
    resolveProviderValues('openai'),
  ]);
  const gemini = gem.configStatus === 'enabled';
  const openai = oai.configStatus === 'enabled';
  return { gemini, openai, any: gemini || openai };
}

async function resolveProviderOrder(
  preferred: AiProviderChoice = 'auto',
): Promise<ActiveAiProvider[]> {
  const avail = await getAvailableAiProviders();
  if (!avail.any) {
    throw new Error('AI generation is not configured');
  }

  if (preferred === 'openai') {
    if (!avail.openai) {
      throw new Error('OpenAI is not configured.');
    }
    return avail.gemini ? ['openai', 'gemini'] : ['openai'];
  }

  if (preferred === 'gemini') {
    if (!avail.gemini) {
      throw new Error('Gemini API is not configured.');
    }
    return avail.openai ? ['gemini', 'openai'] : ['gemini'];
  }

  const order: ActiveAiProvider[] = [];
  if (avail.gemini) order.push('gemini');
  if (avail.openai) order.push('openai');
  return order;
}

export async function generateBookPlanWithDualAi(params: {
  prompt: string;
  templateName?: string | null;
  referenceContext?: string;
  targetAudience?: string;
  tone?: string;
  chapterCount?: number;
  provider?: AiProviderChoice;
}): Promise<{ plan: GeneratedBookPlan; providerUsed: ActiveAiProvider }> {
  const order = await resolveProviderOrder(params.provider);
  let lastError: unknown = null;

  for (const provider of order) {
    try {
      const options = {
        referenceContext: params.referenceContext,
        targetAudience: params.targetAudience,
        tone: params.tone,
        chapterCount: params.chapterCount,
      };
      const plan =
        provider === 'openai'
          ? await generateBookPlanWithOpenAI(params.prompt, params.templateName, options)
          : await generateBookPlanWithGemini(params.prompt, params.templateName, options);
      return { plan, providerUsed: provider };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI planning failed.');
}

export async function generateBookChaptersWithDualAi(params: {
  title: string;
  prompt: string;
  bookType: string;
  chapterTitles: string[];
  blueprint?: Partial<BookBlueprint> | null;
  provider?: AiProviderChoice;
}): Promise<{ chapters: GeneratedChapterContent[]; providerUsed: ActiveAiProvider }> {
  const order = await resolveProviderOrder(params.provider);
  let lastError: unknown = null;

  for (const provider of order) {
    try {
      const chapters =
        provider === 'openai'
          ? await generateBookChaptersWithOpenAI(params)
          : await generateBookChaptersWithGemini(params);
      return { chapters, providerUsed: provider };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI generation failed.');
}

export async function generateSingleChapterWithDualAi(params: {
  title: string;
  prompt: string;
  bookType: string;
  chapterIndex: number;
  chapterTitle: string;
  allChapterTitles: string[];
  blueprint?: Partial<BookBlueprint> | null;
  priorRecaps?: string[];
  nextChapterTitle?: string | null;
  provider?: AiProviderChoice;
}): Promise<{ chapter: GeneratedChapterContent; providerUsed: ActiveAiProvider }> {
  const order = await resolveProviderOrder(params.provider);
  let lastError: unknown = null;

  for (const provider of order) {
    try {
      const chapter =
        provider === 'openai'
          ? await generateSingleChapterWithOpenAI(params)
          : await generateSingleChapterWithGemini(params);
      return { chapter, providerUsed: provider };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI chapter generation failed.');
}

export async function assistChapterEditWithDualAi(params: {
  bookTitle: string;
  bookType?: string;
  chapterTitle: string;
  currentContent: string;
  instruction: string;
  previousSummary?: string;
  nextChapterTitle?: string;
  blueprint?: Partial<BookBlueprint> | null;
  provider?: AiProviderChoice;
}): Promise<{ content: string; providerUsed: ActiveAiProvider }> {
  const order = await resolveProviderOrder(params.provider);
  let lastError: unknown = null;

  for (const provider of order) {
    try {
      const content =
        provider === 'openai'
          ? await assistChapterEditWithOpenAI(params)
          : await assistChapterEditWithGemini(params);
      return { content, providerUsed: provider };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI chapter editing failed.');
}
