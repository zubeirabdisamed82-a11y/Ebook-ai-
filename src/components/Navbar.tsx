import { useEffect, useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import type { AppRoute, NavigateOptions } from '../types';
import { BrandLogo } from './BrandLogo';

interface NavbarProps {
  route: AppRoute;
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
}

const NAV_LINKS = [
  { label: 'How It Works', hash: '#how' },
  { label: 'Features', hash: '#features' },
  { label: 'Pricing', hash: '#pricing' },
  { label: 'FAQ', hash: '#faq' },
];

export function Navbar({ route, onNavigate }: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 8);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleSectionLink = (hash: string) => {
    setMobileMenuOpen(false);
    if (route !== '/') {
      onNavigate('/', { hash });
      return;
    }
    const target = document.getElementById(hash.replace('#', ''));
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleLogIn = () => {
    setMobileMenuOpen(false);
    onNavigate('/login');
  };

  const handleStartCreating = () => {
    setMobileMenuOpen(false);
    onNavigate('/signup', { selectedPlan: null });
  };

  const handleLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    if (route !== '/') {
      onNavigate('/');
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <header
      className={`sticky top-0 z-50 w-full bg-white/95 backdrop-blur-sm transition-[border-color] duration-200 dark:bg-[#0B0B0C]/95 ${
        scrolled || mobileMenuOpen
          ? 'border-b border-[#E8E8E8] dark:border-[#262628]'
          : 'border-b border-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-5 sm:px-8">
        {/* Left: Feather Pen Logo + Wordmark */}
        <a
          href="/"
          onClick={handleLogoClick}
          className="shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#F5F5F5]"
        >
          <BrandLogo />
        </a>

        {/* Center: Four Smooth-Scroll Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-7 md:flex"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.hash}
              href={`/${item.hash}`}
              onClick={(e) => {
                e.preventDefault();
                handleSectionLink(item.hash);
              }}
              className="whitespace-nowrap shrink-0 text-[15px] font-medium text-[#404040] underline-offset-4 transition-colors duration-150 hover:text-[#0A0A0A] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F5] dark:focus-visible:outline-[#F5F5F5]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Right: Plain Log In Link + Solid Start Creating Pill Button */}
        <div className="flex shrink-0 items-center gap-6">
          <div className="hidden items-center gap-6 md:flex">
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault();
                handleLogIn();
              }}
              className="whitespace-nowrap shrink-0 text-[15px] font-medium text-[#0A0A0A] underline-offset-4 transition-colors duration-150 hover:text-[#404040] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A] dark:text-[#F5F5F5] dark:hover:text-[#A1A1AA]"
            >
              Log In
            </a>

            <button
              type="button"
              onClick={handleStartCreating}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full bg-[#0A0A0A] px-5 py-2.5 text-[14px] font-semibold text-white transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
            >
              <span>Start Creating</span>
              <ArrowRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[#0A0A0A] transition-colors hover:bg-[#F5F5F5] focus-visible:outline-2 focus-visible:outline-[#0A0A0A] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Full-Width Dropdown */}
      {mobileMenuOpen && (
        <div className="border-t border-[#E8E8E8] bg-white px-5 pb-6 pt-3 dark:border-[#262628] dark:bg-[#0B0B0C] md:hidden">
          <div className="flex flex-col">
            {NAV_LINKS.map((item) => (
              <a
                key={item.hash}
                href={`/${item.hash}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleSectionLink(item.hash);
                }}
                className="flex h-12 w-full items-center text-[16px] font-medium text-[#0A0A0A] underline-offset-4 hover:underline dark:text-[#F5F5F5]"
              >
                {item.label}
              </a>
            ))}
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault();
                handleLogIn();
              }}
              className="flex h-12 w-full items-center text-[16px] font-medium text-[#0A0A0A] underline-offset-4 hover:underline dark:text-[#F5F5F5]"
            >
              Log In
            </a>
            <div className="pt-3">
              <button
                type="button"
                onClick={handleStartCreating}
                className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#0A0A0A] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#262626] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5]"
              >
                <span>Start Creating</span>
                <ArrowRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
