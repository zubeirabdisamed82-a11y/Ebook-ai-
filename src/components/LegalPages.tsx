import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { AppRoute } from '../types';

export type InfoRoute =
  | 'privacy'
  | 'terms'
  | 'cookies'
  | 'contact'
  | 'blog'
  | 'tools'
  | 'ebook-types'
  | 'glossary'
  | 'for/creators'
  | 'for/authors'
  | 'for/educators'
  | 'for/publishers';

interface LegalPageProps {
  type: InfoRoute;
  onNavigate: (to: AppRoute) => void;
}

interface PageSectionItem {
  heading: string;
  body: string;
  status?: string;
}

interface PageContentConfig {
  title: string;
  subtitle: string;
  layout?: 'prose' | 'cards';
  sections: PageSectionItem[];
  showCta?: boolean;
}

const PAGE_CONTENT: Record<InfoRoute, PageContentConfig> = {
  blog: {
    title: 'Blog',
    subtitle: 'Guides, inspiration, and updates on creating complete books with Ebook AI.',
    layout: 'cards',
    sections: [
      {
        heading: 'Book creation tips',
        body: 'Practical ways to turn rough ideas, notes, and outlines into a structured, readable book project.',
      },
      {
        heading: 'Writing advice',
        body: 'Techniques for keeping tone, pacing, and narrative continuity steady from the opening chapter to the end.',
      },
      {
        heading: 'Illustration and design inspiration',
        body: 'Approaches for pairing story text with cohesive covers, spot illustrations, and clean page layouts.',
      },
      {
        heading: 'Publishing guides',
        body: 'Walkthroughs on preparing EPUB, print-ready PDF, and DOCX files for digital distribution or print.',
      },
      {
        heading: 'Updates and announcements',
        body: 'Release notes covering new book formats, layout improvements, and capabilities across Ebook AI.',
      },
    ],
    showCta: true,
  },
  tools: {
    title: 'Free Tools',
    subtitle: 'Standalone planning helpers for authors and creators. Each tool below is currently in development.',
    layout: 'cards',
    sections: [
      {
        heading: 'Free AI book idea generator',
        status: 'Coming soon',
        body: 'Explore fresh book concepts tailored to your audience, genre, and format.',
      },
      {
        heading: 'Book title generator',
        status: 'Coming soon',
        body: 'Brainstorm clear, memorable titles and subtitles matched to your book premise.',
      },
      {
        heading: 'Story idea generator',
        status: 'Coming soon',
        body: 'Develop character premises, settings, and plot hooks for fiction and children’s stories.',
      },
      {
        heading: 'Chapter outline generator',
        status: 'Coming soon',
        body: 'Map out a structured chapter-by-chapter blueprint before writing your manuscript.',
      },
      {
        heading: 'Book description generator',
        status: 'Coming soon',
        body: 'Draft clear back-cover copy and storefront summaries for your finished book.',
      },
    ],
  },
  'ebook-types': {
    title: 'Ebook Types',
    subtitle: 'Formats you can plan, write, illustrate, and export with Ebook AI.',
    layout: 'cards',
    sections: [
      {
        heading: "Children's books",
        body: 'Illustrated bedtime stories, picture books, and age-appropriate early reader tales.',
      },
      {
        heading: 'Business ebooks',
        body: 'Practical handbooks, company playbooks, lead magnets, and founder guides.',
      },
      {
        heading: 'Colouring books',
        body: 'Themed collections of clean black-and-white line art formatted for printable pages.',
      },
      {
        heading: 'Workbooks and journals',
        body: 'Guided reflection journals, structured exercises, prompts, and printable worksheets.',
      },
      {
        heading: 'Novels and stories',
        body: 'Long-form fiction, short story collections, and serialized chapters with steady voice.',
      },
      {
        heading: 'Educational books',
        body: 'Study guides, lesson companions, introductory textbooks, and curriculum handouts.',
      },
      {
        heading: 'Image-only books',
        body: 'Visual storybooks, illustrated albums, and art-led page sequences without body prose.',
      },
    ],
    showCta: true,
  },
  glossary: {
    title: 'Glossary',
    subtitle: 'Clear explanations of publishing, writing, illustration, and book-design terminology.',
    layout: 'cards',
    sections: [
      {
        heading: 'EPUB',
        body: 'A standard reflowable ebook file format that adapts text layout cleanly across e-readers, tablets, and phones.',
      },
      {
        heading: 'Trim Size',
        body: 'The final cut width and height of a printed book page, such as 6 × 9 inches for trade books or 8.5 × 11 inches for workbooks.',
      },
      {
        heading: 'Bleed',
        body: 'Extra image or background margin extending past the trim line so edge-to-edge illustrations print without white borders.',
      },
      {
        heading: 'Front Matter & Back Matter',
        body: 'Opening pages (title page, copyright, table of contents) and closing pages (appendices, glossary, author bio) framing the main chapters.',
      },
      {
        heading: 'Chapter Outline',
        body: 'A structured chapter-by-chapter roadmap detailing topics, narrative beats, and key takeaways prior to full drafting.',
      },
      {
        heading: 'Line Art',
        body: 'High-contrast black-and-white illustration with clean outlines and open spaces, commonly used in colouring books and diagrams.',
      },
      {
        heading: 'Typesetting',
        body: 'Arranging typography, line spacing, margins, and chapter headings so a book reads comfortably on screen or paper.',
      },
      {
        heading: 'DPI (Dots Per Inch)',
        body: 'A measure of image resolution indicating print sharpness; high-resolution artwork is prepared for crisp printed pages.',
      },
    ],
  },
  'for/creators': {
    title: 'Built for Creators',
    subtitle: 'Turn your knowledge, stories, and visual concepts into finished books you can share or publish.',
    layout: 'prose',
    sections: [
      {
        heading: 'From Idea to Complete Book',
        body: 'Start with a prompt, an outline, or reference notes and watch Ebook AI structure, draft, and format every chapter in one place.',
      },
      {
        heading: 'Consistent Style Across Every Page',
        body: 'Keep your tone, visual direction, and formatting cohesive whether you are creating an illustrated story, a colouring book, or a digital guide.',
      },
    ],
    showCta: true,
  },
  'for/authors': {
    title: 'Built for Authors',
    subtitle: 'Move from rough premise to structured chapters while keeping your characters and voice consistent.',
    layout: 'prose',
    sections: [
      {
        heading: 'Chapter-by-Chapter Continuity',
        body: 'Attach character sheets, plot beats, or background notes so later chapters stay grounded in earlier events and details.',
      },
      {
        heading: 'Flexible Chapter Revisions',
        body: 'Refine individual scenes, adjust pacing, and export clean EPUB, PDF, and DOCX files whenever your manuscript is ready.',
      },
    ],
    showCta: true,
  },
  'for/educators': {
    title: 'Built for Educators',
    subtitle: 'Create clear study guides, lesson companions, and printable workbooks tailored to your students.',
    layout: 'prose',
    sections: [
      {
        heading: 'Structured Learning Material',
        body: 'Organize curriculum notes or reference PDFs into progressive chapters, summaries, and guided exercises.',
      },
      {
        heading: 'Ready for Print and Digital Reading',
        body: 'Export clean PDFs for classroom handouts or EPUB files for students reading on tablets and e-readers.',
      },
    ],
    showCta: true,
  },
  'for/publishers': {
    title: 'Built for Publishers',
    subtitle: 'Accelerate outlining, drafting, and layout preparation across multiple titles in one workspace.',
    layout: 'prose',
    sections: [
      {
        heading: 'Consistent Editorial Blueprints',
        body: 'Standardize chapter structures, style references, and visual direction across series and imprints.',
      },
      {
        heading: 'Production-Ready Exports',
        body: 'Generate formatted EPUB, print-ready PDF, and editable DOCX manuscripts with clean typography and tables of contents.',
      },
    ],
    showCta: true,
  },
  contact: {
    title: 'Contact',
    subtitle: 'Questions about Ebook AI, plans, or exports? Reach us directly by email.',
    layout: 'prose',
    sections: [
      {
        heading: 'Support',
        body: 'Email support@ebook-ai.com and our team will get back to you as soon as possible.',
      },
      {
        heading: 'General Inquiries',
        body: 'For product questions, feedback, or publishing inquiries, write to support@ebook-ai.com.',
      },
    ],
    showCta: true,
  },
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'Last updated: November 2026',
    layout: 'prose',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'Ebook AI collects only the information needed to provide our service, such as account contact details you provide when signing up and the prompts, reference files, and book manuscripts you create within the workspace.',
      },
      {
        heading: '2. How We Use Your Content',
        body: 'Your book prompts, uploaded reference materials, and generated chapters are used strictly to build and export your book projects. We do not sell your personal information or publish your manuscripts.',
      },
      {
        heading: '3. Data Retention & Deletion',
        body: 'You may request export or deletion of your account information and stored projects at any time by contacting support@ebook-ai.com.',
      },
      {
        heading: '4. Contact',
        body: 'If you have questions about how Ebook AI handles privacy, write to us at support@ebook-ai.com.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'Last updated: November 2026',
    layout: 'prose',
    sections: [
      {
        heading: '1. Using Ebook AI',
        body: 'By accessing Ebook AI, you agree to use the service lawfully and responsibly. You are responsible for ensuring you have the necessary rights to any reference files or source materials you upload.',
      },
      {
        heading: '2. Ownership of Your Books',
        body: 'You retain full ownership and publishing rights to the books, outlines, and artwork you create using Ebook AI.',
      },
      {
        heading: '3. Subscriptions & Billing',
        body: 'Monthly plans (Starter, Pro, and Studio) renew monthly and can be changed or canceled at any time prior to the next billing date.',
      },
      {
        heading: '4. Contact',
        body: 'For questions regarding these terms, reach out to support@ebook-ai.com.',
      },
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    subtitle: 'Last updated: November 2026',
    layout: 'prose',
    sections: [
      {
        heading: '1. Essential Cookies',
        body: 'Ebook AI uses strictly necessary browser storage and essential cookies to keep navigation, session state, and security protections functioning reliably.',
      },
      {
        heading: '2. Preference Storage',
        body: 'We may store simple interface preferences—such as draft prompt state during navigation—locally in your browser so your work is not lost.',
      },
      {
        heading: '3. Managing Cookies',
        body: 'You can clear or block cookies through your browser settings at any time. Questions can be sent to support@ebook-ai.com.',
      },
    ],
  },
};

export function LegalPage({ type, onNavigate }: LegalPageProps) {
  const doc = PAGE_CONTENT[type];
  const isCardsLayout = doc.layout === 'cards';

  return (
    <article className="mx-auto max-w-[880px] px-5 py-16 sm:px-8 sm:py-24">
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[#4B4B4B] transition-colors hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5]"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        <span>Back to Ebook AI</span>
      </button>

      <header className="mt-8 border-b border-[#E8E8E8] pb-8 dark:border-[#262628]">
        <h1 className="font-display text-[32px] font-bold leading-[1.15] tracking-[-0.025em] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[42px]">
          {doc.title}
        </h1>
        <p className="mt-3 max-w-[620px] text-[15px] leading-[1.6] text-[#595959] dark:text-[#A1A1AA]">
          {doc.subtitle}
        </p>
      </header>

      {isCardsLayout ? (
        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {doc.sections.map((section) => (
            <section
              key={section.heading}
              className="rounded-[16px] border border-[#E8E8E8] bg-white p-6 dark:border-[#262628] dark:bg-[#141416]"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-[17px] font-bold leading-[1.35] text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {section.heading}
                </h2>
                {section.status && (
                  <span className="shrink-0 text-[12px] font-medium text-[#595959] dark:text-[#A1A1AA]">
                    {section.status}
                  </span>
                )}
              </div>
              <p className="mt-2.5 text-[14px] leading-[1.65] text-[#4B4B4B] dark:text-[#A1A1AA]">
                {section.body}
              </p>
            </section>
          ))}
        </div>
      ) : (
        <div className="mt-10 space-y-9">
          {doc.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="font-display text-[19px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                {section.heading}
              </h2>
              <p className="mt-2.5 text-[15px] leading-[1.7] text-[#4B4B4B] dark:text-[#A1A1AA]">
                {section.body}
              </p>
            </section>
          ))}
        </div>
      )}

      {doc.showCta && (
        <div className="mt-14 border-t border-[#E8E8E8] pt-10 dark:border-[#262628]">
          <button
            type="button"
            onClick={() => onNavigate('/signup')}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#0A0A0A] px-6 py-3 text-[14px] font-semibold text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
          >
            <span>Start Creating</span>
            <ArrowRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
}
