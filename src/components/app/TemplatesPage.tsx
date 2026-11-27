import { useState } from 'react';
import { X } from 'lucide-react';

type TemplateCategory =
  | 'All'
  | "Children's"
  | 'Business'
  | 'Workbook'
  | 'Novel'
  | 'Educational'
  | 'Image-only'
  | 'Colouring';

export interface BookTemplate {
  id: string;
  title: string;
  category: Exclude<TemplateCategory, 'All'>;
  pagesLabel: string;
  summary: string;
  structure: string[];
  starterPrompt: string;
}

const CATEGORIES: TemplateCategory[] = [
  'All',
  "Children's",
  'Business',
  'Workbook',
  'Novel',
  'Educational',
  'Image-only',
  'Colouring',
];

const TEMPLATES: BookTemplate[] = [
  {
    id: 'childrens-bedtime',
    title: 'Illustrated Bedtime Story',
    category: "Children's",
    pagesLabel: '24-page spread layout',
    summary: 'Short lyrical sentences paired with full-bleed illustration cues on every two-page spread.',
    structure: ['Title & Dedication Spread', '10 Illustrated Story Spreads', 'Gentle Closing Goodnight Page'],
    starterPrompt:
      "Create a 24-page illustrated children's bedtime story for ages 4–7 with warm, rhythmic read-aloud text and watercolor scene descriptions for every spread.",
  },
  {
    id: 'business-handbook',
    title: 'Founder Playbook & Guide',
    category: 'Business',
    pagesLabel: '8-chapter structured format',
    summary: 'Actionable non-fiction layout with chapter takeaways, frameworks, and implementation checklists.',
    structure: ['Executive Introduction', '6 Core Strategy Chapters', 'Action Checklist Appendix'],
    starterPrompt:
      'Create an 8-chapter business handbook with clear frameworks, practical examples, bulleted takeaways at the end of each chapter, and a launch checklist.',
  },
  {
    id: 'guided-workbook',
    title: '30-Day Guided Workbook',
    category: 'Workbook',
    pagesLabel: 'Interactive prompt layout',
    summary: 'Clean exercise pages combining short lessons, numbered prompts, and spacious reflection boxes.',
    structure: ['How to Use This Workbook', 'Weekly Theme Intros', '30 Daily Exercise Pages'],
    starterPrompt:
      'Design a structured 30-day workbook with short daily reflections, guided fill-in exercises, and weekly summary check-ins.',
  },
  {
    id: 'fiction-novel',
    title: 'Chapter-Driven Fiction Novel',
    category: 'Novel',
    pagesLabel: '12-chapter narrative',
    summary: 'Classic trade-book prose styling built for steady pacing, character dialogue, and chapter breaks.',
    structure: ['Prologue & Opening Hook', '10 Rising-Action Chapters', 'Climax & Resolution'],
    starterPrompt:
      'Outline and write a 12-chapter fiction novel with distinct character voices, clear scene transitions, and consistent plot continuity.',
  },
  {
    id: 'educational-guide',
    title: 'Beginner Study Companion',
    category: 'Educational',
    pagesLabel: 'Lesson-by-lesson format',
    summary: 'Step-by-step instructional chapters featuring key definitions, examples, and review questions.',
    structure: ['Learning Objectives', 'Modular Concept Lessons', 'Glossary & Review Questions'],
    starterPrompt:
      'Write an approachable educational study guide that explains foundational concepts step by step with concrete examples and chapter-end review questions.',
  },
  {
    id: 'image-only-story',
    title: 'Wordless Picture Journey',
    category: 'Image-only',
    pagesLabel: '20-spread visual sequence',
    summary: 'Pure visual storytelling sequence with detailed scene-by-scene illustration prompts and zero body text.',
    structure: ['Cover & Title Illustration', '18 Wordless Visual Spreads', 'Closing Illustration'],
    starterPrompt:
      'Plan a 20-page image-only picture book told entirely through sequential visual scenes without body text.',
  },
  {
    id: 'colouring-collection',
    title: 'Themed Line-Art Colouring Book',
    category: 'Colouring',
    pagesLabel: '24 single-sided pages',
    summary: 'Balanced black-and-white line-art layout sized for clean printing and comfortable colouring.',
    structure: ['Belongs-To Title Page', '24 Line-Art Illustration Pages', 'Blank Backing Spacing'],
    starterPrompt:
      'Create a 24-page themed colouring book with clean black-and-white line art, balanced margins, and varied scene compositions.',
  },
];

interface TemplatesPageProps {
  onUseTemplate: (template: BookTemplate) => void;
}

export function TemplatesPage({ onUseTemplate }: TemplatesPageProps) {
  const [selectedCategory, setSelectedCategory] = useState<TemplateCategory>('All');
  const [previewTemplate, setPreviewTemplate] = useState<BookTemplate | null>(null);

  const visibleTemplates =
    selectedCategory === 'All'
      ? TEMPLATES
      : TEMPLATES.filter((t) => t.category === selectedCategory);

  return (
    <div className="mx-auto max-w-[1040px] px-5 py-10 sm:px-8 sm:py-12">
      <header className="border-b border-[#E8E8E8] pb-6 dark:border-[#262628]">
        <h1 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
          Templates
        </h1>
        <p className="mt-1.5 text-[15px] text-[#6B6B6B] dark:text-[#A1A1AA]">
          Start with a proven book structure and customize the topic in Create Ebook.
        </p>
      </header>

      {/* Category Filters */}
      <div className="mt-6 flex flex-wrap gap-2">
        {CATEGORIES.map((category) => {
          const isActive = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={`cursor-pointer rounded-full border px-4 py-1.5 text-[13px] transition-colors ${
                isActive
                  ? 'border-[#0A0A0A] bg-[#0A0A0A] font-semibold text-white dark:border-[#F5F5F5] dark:bg-[#F5F5F5] dark:text-[#0A0A0A]'
                  : 'border-[#E8E8E8] bg-white font-medium text-[#404040] hover:border-[#0A0A0A] hover:text-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:text-[#A1A1AA] dark:hover:border-[#F5F5F5] dark:hover:text-[#F5F5F5]'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      {/* Template Grid */}
      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {visibleTemplates.map((template) => (
          <button
            key={template.id}
            type="button"
            onClick={() => setPreviewTemplate(template)}
            className="group flex cursor-pointer flex-col rounded-[20px] border border-[#E8E8E8] bg-white p-5 text-left transition-all duration-150 hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#141416] dark:hover:border-[#F5F5F5]"
          >
            {/* Minimalist Monochrome Book-Spread Preview Wireframe */}
            <div className="flex h-36 w-full items-center justify-center rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#0B0B0C]">
              <div className="grid h-full w-40 grid-cols-2 gap-2 rounded-lg border border-[#E8E8E8] bg-white p-2.5 dark:border-[#262628] dark:bg-[#141416]">
                <div className="flex flex-col justify-between border-r border-[#E8E8E8] pr-2 dark:border-[#262628]">
                  <div className="h-2 w-10 rounded-sm bg-[#0A0A0A] dark:bg-[#F5F5F5]" />
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full rounded-sm bg-[#E8E8E8] dark:bg-[#262628]" />
                    <div className="h-1.5 w-4/5 rounded-sm bg-[#E8E8E8] dark:bg-[#262628]" />
                    <div className="h-1.5 w-full rounded-sm bg-[#E8E8E8] dark:bg-[#262628]" />
                  </div>
                </div>
                <div className="flex flex-col justify-between pl-0.5">
                  <div className="h-10 w-full rounded-sm border border-[#E8E8E8] bg-[#FAFAFA] dark:border-[#262628] dark:bg-[#1A1A1D]" />
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-sm bg-[#E8E8E8] dark:bg-[#262628]" />
                    <div className="h-1.5 w-3/4 rounded-sm bg-[#E8E8E8] dark:bg-[#262628]" />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 text-[12px] text-[#6B6B6B] dark:text-[#A1A1AA]">
              <span className="font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                {template.category}
              </span>
              <span>{template.pagesLabel}</span>
            </div>

            <h2 className="font-display mt-1.5 text-[17px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
              {template.title}
            </h2>
            <p className="mt-2 line-clamp-2 text-[14px] leading-[1.55] text-[#6B6B6B] dark:text-[#A1A1AA]">
              {template.summary}
            </p>
          </button>
        ))}
      </div>

      {/* Template Preview Modal */}
      {previewTemplate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-preview-title"
          onClick={() => setPreviewTemplate(null)}
        >
          <div
            className="w-full max-w-[580px] rounded-[20px] border border-[#E8E8E8] bg-white p-6 shadow-[0_20px_50px_rgba(10,10,10,0.14)] dark:border-[#262628] dark:bg-[#141416] sm:p-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#E8E8E8] pb-4 dark:border-[#262628]">
              <div>
                <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                  {previewTemplate.category} · {previewTemplate.pagesLabel}
                </p>
                <h2
                  id="template-preview-title"
                  className="font-display mt-1 text-[22px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]"
                >
                  {previewTemplate.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                aria-label="Close template preview"
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#6B6B6B] transition-colors hover:bg-[#F4F4F4] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E22] dark:hover:text-[#F5F5F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-5 text-[15px] leading-[1.6] text-[#0A0A0A] dark:text-[#F5F5F5]">
              {previewTemplate.summary}
            </p>

            <div className="mt-5">
              <p className="text-[13px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                Included Structure
              </p>
              <ul className="mt-2.5 space-y-2 text-[14px] text-[#6B6B6B] dark:text-[#A1A1AA]">
                {previewTemplate.structure.map((part, idx) => (
                  <li key={part} className="flex items-center gap-2.5">
                    <span className="tabular-nums text-[12px] font-semibold text-[#0A0A0A] dark:text-[#F5F5F5]">
                      0{idx + 1}
                    </span>
                    <span>{part}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-5 rounded-xl border border-[#E8E8E8] bg-[#FAFAFA] p-4 dark:border-[#262628] dark:bg-[#1A1A1D]">
              <p className="text-[12px] font-semibold text-[#6B6B6B] dark:text-[#A1A1AA]">
                Starter Prompt
              </p>
              <p className="mt-1.5 text-[14px] leading-[1.55] text-[#0A0A0A] dark:text-[#F5F5F5]">
                {previewTemplate.starterPrompt}
              </p>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                className="cursor-pointer rounded-full border border-[#E8E8E8] bg-white px-5 py-2.5 text-[14px] font-medium text-[#0A0A0A] hover:border-[#0A0A0A] dark:border-[#262628] dark:bg-[#0B0B0C] dark:text-[#F5F5F5] dark:hover:border-[#F5F5F5]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen = previewTemplate;
                  setPreviewTemplate(null);
                  onUseTemplate(chosen);
                }}
                className="cursor-pointer rounded-full bg-[#0A0A0A] px-6 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
              >
                Use This Template
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
