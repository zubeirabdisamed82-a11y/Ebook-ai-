import type { AppRoute, NavigateOptions } from '../types';
import { BrandLogo } from './BrandLogo';

interface FooterProps {
  route: AppRoute;
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
}

const PRODUCT_LINKS = [
  { label: 'How It Works', hash: '#how' },
  { label: 'Features', hash: '#features' },
  { label: 'Pricing', hash: '#pricing' },
  { label: 'FAQ', hash: '#faq' },
];

const RESOURCES_LINKS: Array<{ label: string; to: AppRoute }> = [
  { label: 'Blog', to: '/blog' },
  { label: 'Free Tools', to: '/tools' },
  { label: 'Ebook Types', to: '/ebook-types' },
  { label: 'Glossary', to: '/glossary' },
];

const FOR_LINKS: Array<{ label: string; to: AppRoute }> = [
  { label: 'Creators', to: '/for/creators' },
  { label: 'Authors', to: '/for/authors' },
  { label: 'Educators', to: '/for/educators' },
  { label: 'Publishers', to: '/for/publishers' },
];

const COMPANY_LINKS: Array<{ label: string; to: AppRoute }> = [
  { label: 'Contact', to: '/contact' },
  { label: 'Privacy', to: '/privacy' },
  { label: 'Terms', to: '/terms' },
  { label: 'Cookies', to: '/cookies' },
];

export function Footer({ route, onNavigate }: FooterProps) {
  const handleAnchor = (hash: string) => {
    if (route !== '/') {
      onNavigate('/', { hash });
      return;
    }
    const target = document.getElementById(hash.replace('#', ''));
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <footer className="border-t border-[#E8E8E8] bg-white dark:border-[#262628] dark:bg-[#0B0B0C]">
      <div className="mx-auto max-w-[1120px] px-5 pb-12 pt-16 sm:px-8">
        {/* 5-column desktop grid, 2-3 col tablet, 2 neat left-aligned columns on mobile */}
        <div className="grid grid-cols-2 items-start gap-x-8 gap-y-12 sm:grid-cols-3 lg:grid-cols-5">
          {/* Column 1: Brand Lockup */}
          <div className="col-span-2 text-left sm:col-span-3 lg:col-span-1">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/');
              }}
              className="inline-flex focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#F5F5F5]"
            >
              <BrandLogo />
            </a>
            <p className="mt-4 text-[14px] leading-[1.55] text-[#4B4B4B] dark:text-[#A1A1AA]">
              Turn your ideas into a book in minutes.
            </p>
            <p className="mt-4 text-[14px]">
              <a
                href="mailto:support@ebook-ai.com"
                className="font-medium text-[#0A0A0A] underline-offset-4 transition-colors hover:underline dark:text-[#F5F5F5]"
              >
                support@ebook-ai.com
              </a>
            </p>
          </div>

          {/* Column 2: PRODUCT */}
          <div className="text-left">
            <h3 className="font-display text-[13px] font-bold leading-6 tracking-[0.04em] text-[#0A0A0A] dark:text-[#F5F5F5]">
              PRODUCT
            </h3>
            <ul className="mt-4 space-y-3 text-[14px] text-[#4B4B4B] dark:text-[#A1A1AA]">
              {PRODUCT_LINKS.map((item) => (
                <li key={item.hash}>
                  <a
                    href={`/${item.hash}`}
                    onClick={(e) => {
                      e.preventDefault();
                      handleAnchor(item.hash);
                    }}
                    className="inline-block underline-offset-4 transition-colors hover:text-[#0A0A0A] hover:underline dark:hover:text-[#F5F5F5]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: RESOURCES */}
          <div className="text-left">
            <h3 className="font-display text-[13px] font-bold leading-6 tracking-[0.04em] text-[#0A0A0A] dark:text-[#F5F5F5]">
              RESOURCES
            </h3>
            <ul className="mt-4 space-y-3 text-[14px] text-[#4B4B4B] dark:text-[#A1A1AA]">
              {RESOURCES_LINKS.map((item) => (
                <li key={item.to}>
                  <a
                    href={item.to}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(item.to);
                    }}
                    className="inline-block underline-offset-4 transition-colors hover:text-[#0A0A0A] hover:underline dark:hover:text-[#F5F5F5]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: FOR */}
          <div className="text-left">
            <h3 className="font-display text-[13px] font-bold leading-6 tracking-[0.04em] text-[#0A0A0A] dark:text-[#F5F5F5]">
              FOR
            </h3>
            <ul className="mt-4 space-y-3 text-[14px] text-[#4B4B4B] dark:text-[#A1A1AA]">
              {FOR_LINKS.map((item) => (
                <li key={item.to}>
                  <a
                    href={item.to}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(item.to);
                    }}
                    className="inline-block underline-offset-4 transition-colors hover:text-[#0A0A0A] hover:underline dark:hover:text-[#F5F5F5]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 5: COMPANY */}
          <div className="text-left">
            <h3 className="font-display text-[13px] font-bold leading-6 tracking-[0.04em] text-[#0A0A0A] dark:text-[#F5F5F5]">
              COMPANY
            </h3>
            <ul className="mt-4 space-y-3 text-[14px] text-[#4B4B4B] dark:text-[#A1A1AA]">
              {COMPANY_LINKS.map((item) => (
                <li key={item.to}>
                  <a
                    href={item.to}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(item.to);
                    }}
                    className="inline-block underline-offset-4 transition-colors hover:text-[#0A0A0A] hover:underline dark:hover:text-[#F5F5F5]"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Footer Bottom */}
        <div className="mt-14 flex flex-col items-start justify-between gap-3 border-t border-[#E8E8E8] pt-8 text-[13px] text-[#595959] dark:border-[#262628] dark:text-[#A1A1AA] sm:flex-row sm:items-center">
          <p>© 2026 Ebook AI. All rights reserved.</p>
          <a
            href="mailto:support@ebook-ai.com"
            className="text-[#0A0A0A] underline-offset-4 transition-colors hover:underline dark:text-[#F5F5F5]"
          >
            support@ebook-ai.com
          </a>
        </div>
      </div>
    </footer>
  );
}
