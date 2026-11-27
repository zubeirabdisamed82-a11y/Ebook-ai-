import { useState } from 'react';
import { ArrowRight, Check, Loader2, Plus } from 'lucide-react';
import type { AppRoute, NavigateOptions, PlanTierId } from '../types';
import { apiFetch } from '../utils/apiFetch';
import { launchPaddleCheckout, setPendingCheckoutTier } from '../utils/paddleCheckout';

interface LandingSectionsProps {
  authenticated?: boolean;
  paddleEnabled?: boolean;
  paddleEnv?: 'sandbox' | 'production' | null;
  paddleClientToken?: string | null;
  userEmail?: string | null;
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
}

const STEPS = [
  {
    number: '01',
    title: 'Describe Your Idea',
    description:
      'Share your book concept, audience, and tone in a single prompt. Attach outlines, research notes, or reference images to guide the style.',
  },
  {
    number: '02',
    title: 'Plan and Create',
    description:
      'Review a structured chapter-by-chapter outline before writing starts, then watch Ebook AI draft and illustrate each chapter in sequence.',
  },
  {
    number: '03',
    title: 'Edit, Preview and Export',
    description:
      'Refine any section, preview every page layout, and download ready-to-publish EPUB, PDF, and DOCX book files.',
  },
];

const FEATURES = [
  {
    span: 'md:col-span-4',
    title: 'Chapter-by-Chapter Continuity',
    description:
      'Every chapter builds directly on the ones before it—keeping character arcs, terminology, examples, and tone consistent from opening page to closing chapter.',
  },
  {
    span: 'md:col-span-2',
    title: 'Reference File Grounding',
    description:
      'Upload research documents, character sheets, or style guides so Ebook AI draws from your own source material.',
  },
  {
    span: 'md:col-span-2',
    title: 'Cohesive Book Artwork',
    description:
      'Generate matched cover concepts, chapter spot illustrations, or clean black-and-white colouring pages in one style.',
  },
  {
    span: 'md:col-span-4',
    title: 'Print & E-Reader Export',
    description:
      'Download finished books in EPUB, print-ready PDF, and editable DOCX with clean typography, margins, and an automatic table of contents.',
  },
  {
    span: 'md:col-span-3',
    title: 'Section-Level Revisions',
    description:
      'Rewrite a single scene, simplify complex explanations, or expand a chapter without disturbing the rest of your manuscript.',
  },
  {
    span: 'md:col-span-3',
    title: 'Made for Every Genre',
    description:
      'From illustrated children’s stories and colouring books to business handbooks, fiction novels, and step-by-step workbooks.',
  },
];

const PRICING_TIERS = [
  {
    id: 'starter',
    name: 'Starter',
    price: '$20',
    period: '/month',
    description: 'For first-time authors testing ideas and publishing short books.',
    highlighted: false,
    features: [
      'Full chapter-by-chapter outlining',
      'Draft up to 3 complete books per month',
      'Attach reference notes and PDFs',
      'EPUB, PDF, and DOCX export',
    ],
    ctaLabel: 'Get Starter',
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '$39',
    period: '/month',
    description: 'For regular creators writing illustrated and full-length books.',
    highlighted: true,
    features: [
      'Everything in Starter',
      'Draft up to 12 complete books per month',
      'Custom cover & chapter illustration generation',
      'Extended reference context & style memory',
    ],
    ctaLabel: 'Get Pro',
  },
  {
    id: 'studio',
    name: 'Studio',
    price: '$79',
    period: '/month',
    description: 'For independent publishers, educators, and multi-title workflows.',
    highlighted: false,
    features: [
      'Everything in Pro',
      'Unlimited book projects and revisions',
      'High-resolution print & colouring book export',
      'Priority rendering for large illustrated titles',
    ],
    ctaLabel: 'Get Studio',
  },
];

const FAQS = [
  {
    question: 'What kinds of books can I create with Ebook AI?',
    answer:
      'You can create fiction novels, children’s bedtime stories, non-fiction guides, business handbooks, educational workbooks, and line-art colouring books. Describe the format you want in the prompt box and Ebook AI adapts the structure and pacing accordingly.',
  },
  {
    question: 'Can I attach my own outlines, notes, or reference images?',
    answer:
      'Yes. Click the plus button inside the prompt box to attach text documents, PDFs, outlines, or reference images. Ebook AI uses your attachments to anchor facts, character details, and visual direction.',
  },
  {
    question: 'What formats can I export my finished book in?',
    answer:
      'Books export as standard EPUB for e-readers, formatted PDF ready for digital distribution or print, and DOCX if you want to make final edits in a traditional word processor.',
  },
  {
    question: 'Do I keep full rights to the books I create?',
    answer:
      'Yes. You retain ownership of your prompts, uploaded materials, and the books you create with Ebook AI, so you can publish, distribute, or sell them wherever you choose.',
  },
  {
    question: 'Can I edit individual chapters or cancel my plan anytime?',
    answer:
      'Yes. You can revise individual chapters or sections directly without starting over, and all monthly plans can be changed or canceled anytime from your account.',
  },
];

export function LandingSections({
  authenticated = false,
  paddleEnabled = false,
  paddleEnv = null,
  paddleClientToken = null,
  userEmail = null,
  onNavigate,
}: LandingSectionsProps) {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [checkoutLoadingTier, setCheckoutLoadingTier] = useState<PlanTierId | null>(null);
  const [pricingError, setPricingError] = useState<string | null>(null);

  const toggleFaq = (index: number) => {
    setOpenFaqIndex((prev) => (prev === index ? null : index));
  };

  const handleSelectPricingPlan = async (tierId: PlanTierId) => {
    setPricingError(null);

    if (!authenticated) {
      setPendingCheckoutTier(tierId);
      onNavigate('/signup', {
        selectedPlan: tierId,
        query: `?plan=${encodeURIComponent(tierId)}`,
      });
      return;
    }

    if (!paddleEnabled) {
      onNavigate('/app/upgrade', {
        selectedPlan: tierId,
        query: `?plan=${encodeURIComponent(tierId)}`,
      });
      return;
    }

    setCheckoutLoadingTier(tierId);
    try {
      const res = await apiFetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tier: tierId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPricingError(data.error || 'Unable to start payment checkout.');
        onNavigate('/app/upgrade', {
          selectedPlan: tierId,
          query: `?plan=${encodeURIComponent(tierId)}`,
        });
        return;
      }

      const launched = await launchPaddleCheckout({
        transactionId: data.transactionId,
        checkoutUrl: data.checkoutUrl,
        paddleEnv: data.paddleEnv ?? paddleEnv,
        clientToken: data.clientToken ?? paddleClientToken,
        customerEmail: userEmail,
        successUrl: `${window.location.origin}/app/upgrade?plan=${encodeURIComponent(tierId)}&checkout_status=success`,
      });
      if (launched === 'none') {
        onNavigate('/app/upgrade', {
          selectedPlan: tierId,
          query: `?plan=${encodeURIComponent(tierId)}`,
        });
      }
    } catch {
      setPricingError('Network error starting checkout. Opening upgrade page...');
      onNavigate('/app/upgrade', {
        selectedPlan: tierId,
        query: `?plan=${encodeURIComponent(tierId)}`,
      });
    } finally {
      setCheckoutLoadingTier(null);
    }
  };

  return (
    <>
      {/* 1. How It Works */}
      <section
        id="how"
        className="scroll-mt-20 border-t border-[#E8E8E8] bg-white py-20 dark:border-[#262628] dark:bg-[#0B0B0C] sm:py-28"
      >
        <div className="mx-auto max-w-[1120px] px-5 sm:px-8">
          <div className="max-w-[580px]">
            <p className="text-[13px] font-semibold tracking-[0.04em] text-[#595959] dark:text-[#A1A1AA]">
              How It Works
            </p>
            <h2 className="font-display mt-3 text-[28px] font-bold leading-[1.18] tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[38px]">
              From a single sentence to a finished book.
            </h2>
            <p className="mt-4 text-[16px] leading-[1.6] text-[#4B4B4B] dark:text-[#A1A1AA]">
              A transparent, step-by-step workspace where you stay in control of the story, structure, and design.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 divide-y divide-[#E8E8E8] border-y border-[#E8E8E8] dark:divide-[#262628] dark:border-[#262628] md:grid-cols-3 md:divide-x md:divide-y-0">
            {STEPS.map((step) => (
              <div key={step.number} className="py-8 md:px-8 md:py-10 md:first:pl-0 md:last:pr-0">
                <span className="font-display tabular-nums text-[14px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {step.number}
                </span>
                <h3 className="font-display mt-4 text-[20px] font-bold leading-[1.3] text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {step.title}
                </h3>
                <p className="mt-3 text-[15px] leading-[1.65] text-[#4B4B4B] dark:text-[#A1A1AA]">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Features */}
      <section
        id="features"
        className="scroll-mt-20 border-t border-[#E8E8E8] bg-white py-20 dark:border-[#262628] dark:bg-[#0B0B0C] sm:py-28"
      >
        <div className="mx-auto max-w-[1120px] px-5 sm:px-8">
          <div className="mx-auto max-w-[600px] text-center">
            <p className="text-[13px] font-semibold tracking-[0.04em] text-[#595959] dark:text-[#A1A1AA]">
              Features
            </p>
            <h2 className="font-display mt-3 text-[28px] font-bold leading-[1.18] tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[38px]">
              Built for complete books, not scattered drafts.
            </h2>
            <p className="mt-4 text-[16px] leading-[1.6] text-[#4B4B4B] dark:text-[#A1A1AA]">
              Thoughtful planning, consistent prose, matched illustrations, and clean book formatting in one place.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-6">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className={`${feature.span} rounded-[20px] border border-[#E8E8E8] bg-white p-7 transition-colors duration-150 hover:border-[#CFCFCF] dark:border-[#262628] dark:bg-[#141416] dark:hover:border-[#52525B] sm:p-8`}
              >
                <h3 className="font-display text-[19px] font-bold leading-[1.3] text-[#0A0A0A] dark:text-[#F5F5F5]">
                  {feature.title}
                </h3>
                <p className="mt-3 text-[15px] leading-[1.65] text-[#4B4B4B] dark:text-[#A1A1AA]">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Pricing */}
      <section
        id="pricing"
        className="scroll-mt-20 border-t border-[#E8E8E8] bg-white py-20 dark:border-[#262628] dark:bg-[#0B0B0C] sm:py-28"
      >
        <div className="mx-auto max-w-[1120px] px-5 sm:px-8">
          <div className="mx-auto max-w-[560px] text-center">
            <p className="text-[13px] font-semibold tracking-[0.04em] text-[#595959] dark:text-[#A1A1AA]">
              Pricing
            </p>
            <h2 className="font-display mt-3 text-[28px] font-bold leading-[1.18] tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[38px]">
              Simple monthly plans.
            </h2>
            <p className="mt-4 text-[16px] leading-[1.6] text-[#4B4B4B] dark:text-[#A1A1AA]">
              Pick the pace that matches how often you write and publish.
            </p>
          </div>

          {pricingError && (
            <p role="alert" className="mt-6 text-center text-[14px] font-medium text-[#991B1B] dark:text-[#F87171]">
              {pricingError}
            </p>
          )}

          <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-stretch">
            {PRICING_TIERS.map((tier) => {
              const tierId = tier.id as PlanTierId;
              const isLoading = checkoutLoadingTier === tierId;
              return (
                <div
                  key={tier.id}
                  className={`flex flex-col justify-between rounded-[20px] bg-white p-8 dark:bg-[#141416] ${
                    tier.highlighted
                      ? 'border-2 border-[#0A0A0A] shadow-[0_12px_36px_rgba(10,10,10,0.07)] dark:border-[#F5F5F5]'
                      : 'border border-[#E8E8E8] dark:border-[#262628]'
                  }`}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="font-display text-[20px] font-bold text-[#0A0A0A] dark:text-[#F5F5F5]">
                        {tier.name}
                      </h3>
                      {tier.highlighted && (
                        <span className="text-[12px] font-semibold tracking-[0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
                          Recommended
                        </span>
                      )}
                    </div>

                    <div className="mt-5 flex items-baseline gap-1">
                      <span className="font-display tabular-nums text-[40px] font-extrabold leading-none tracking-[-0.03em] text-[#0A0A0A] dark:text-[#F5F5F5]">
                        {tier.price}
                      </span>
                      <span className="text-[15px] text-[#595959] dark:text-[#A1A1AA]">
                        {tier.period}
                      </span>
                    </div>

                    <p className="mt-4 text-[15px] leading-[1.6] text-[#4B4B4B] dark:text-[#A1A1AA]">
                      {tier.description}
                    </p>

                    <ul className="mt-7 space-y-3.5 border-t border-[#E8E8E8] pt-6 dark:border-[#262628]">
                      {tier.features.map((item) => (
                        <li
                          key={item}
                          className="flex items-start gap-3 text-[14px] leading-[1.55] text-[#1F1F1F] dark:text-[#E5E5E5]"
                        >
                          <Check
                            className="mt-0.5 h-4 w-4 shrink-0 text-[#0A0A0A] dark:text-[#F5F5F5]"
                            strokeWidth={2.2}
                            aria-hidden="true"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-8">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleSelectPricingPlan(tierId)}
                      className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-6 text-[15px] font-semibold text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] disabled:opacity-60 dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
                    >
                      {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                      <span>{isLoading ? 'Opening Checkout...' : tier.ctaLabel}</span>
                      {!isLoading && <ArrowRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. FAQ Accordion */}
      <section
        id="faq"
        className="scroll-mt-20 border-t border-[#E8E8E8] bg-white py-20 dark:border-[#262628] dark:bg-[#0B0B0C] sm:py-28"
      >
        <div className="mx-auto max-w-[760px] px-5 sm:px-8">
          <div className="text-center">
            <p className="text-[13px] font-semibold tracking-[0.04em] text-[#595959] dark:text-[#A1A1AA]">
              FAQ
            </p>
            <h2 className="font-display mt-3 text-[28px] font-bold leading-[1.18] tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[36px]">
              Frequently asked questions
            </h2>
          </div>

          <div className="mt-12 divide-y divide-[#E8E8E8] border-y border-[#E8E8E8] dark:divide-[#262628] dark:border-[#262628]">
            {FAQS.map((faq, index) => {
              const isOpen = openFaqIndex === index;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    onClick={() => toggleFaq(index)}
                    aria-expanded={isOpen}
                    className="flex w-full cursor-pointer items-center justify-between gap-6 py-6 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#F5F5F5]"
                  >
                    <span className="font-display text-[17px] font-semibold leading-[1.4] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[18px]">
                      {faq.question}
                    </span>
                    <Plus
                      className={`h-5 w-5 shrink-0 text-[#404040] transition-transform duration-200 dark:text-[#A1A1AA] ${
                        isOpen ? 'rotate-45 text-[#0A0A0A] dark:text-[#F5F5F5]' : 'rotate-0'
                      }`}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div className="pb-6 pr-8 text-[15px] leading-[1.68] text-[#4B4B4B] dark:text-[#A1A1AA]">
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Final Call to Action */}
      <section className="border-t border-[#E8E8E8] bg-white py-20 dark:border-[#262628] dark:bg-[#0B0B0C] sm:py-28">
        <div className="mx-auto max-w-[720px] px-5 text-center sm:px-8">
          <h2 className="font-display text-[30px] font-bold leading-[1.15] tracking-[-0.025em] text-[#0A0A0A] dark:text-[#F5F5F5] sm:text-[42px]">
            Ready to write your book?
          </h2>
          <p className="mx-auto mt-4 max-w-[500px] text-[16px] leading-[1.6] text-[#4B4B4B] dark:text-[#A1A1AA] sm:text-[17px]">
            Start with an idea, an outline, or a few rough notes and watch Ebook AI build it chapter by chapter.
          </p>
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={() => onNavigate('/signup', { selectedPlan: null })}
              className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full bg-[#0A0A0A] px-7 py-3.5 text-[15px] font-semibold text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
            >
              <span>Start Creating</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
