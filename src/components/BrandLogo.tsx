import { Feather } from 'lucide-react';

interface BrandLogoProps {
  size?: 'sm' | 'md';
  forceLight?: boolean;
}

export function BrandLogo({ size = 'sm', forceLight = false }: BrandLogoProps) {
  const iconSize = size === 'md' ? 'h-7 w-7' : 'h-5 w-5';
  const textSize = size === 'md' ? 'text-[23px] tracking-[-0.025em]' : 'text-[17px] tracking-[-0.02em]';
  const gapSize = size === 'md' ? 'gap-2.5' : 'gap-2';
  const colorClass = forceLight ? 'text-[#0A0A0A]' : 'text-[#0A0A0A] dark:text-[#F5F5F5]';

  return (
    <span className={`inline-flex shrink-0 items-center ${gapSize} whitespace-nowrap ${colorClass}`}>
      <Feather
        className={`${iconSize} ${colorClass}`}
        strokeWidth={2.2}
        aria-hidden="true"
      />
      <span className={`font-display ${textSize} font-bold ${colorClass}`}>
        Ebook AI
      </span>
    </span>
  );
}
