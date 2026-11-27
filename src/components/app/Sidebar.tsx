import {
  ArrowUpRight,
  BookOpen,
  Feather,
  Inbox,
  LayoutTemplate,
  MessageSquare,
  Paintbrush,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  X,
} from 'lucide-react';
import type { AppRoute, NavigateOptions } from '../../types';

interface SidebarProps {
  route: AppRoute;
  isAdmin?: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNavigate: (to: AppRoute, options?: NavigateOptions) => void;
  onOpenFeedback: () => void;
  isMobileDrawer?: boolean;
  onCloseMobile?: () => void;
}

const PRIMARY_NAV_ITEMS: Array<{
  label: string;
  to: AppRoute;
  icon: typeof Plus;
}> = [
  { label: 'Create Ebook', to: '/app/create', icon: Plus },
  { label: 'My Books', to: '/app/books', icon: BookOpen },
  { label: 'Colouring Books', to: '/app/colouring-books', icon: Paintbrush },
  { label: 'Templates', to: '/app/templates', icon: LayoutTemplate },
];

export function Sidebar({
  route,
  isAdmin = false,
  collapsed,
  onToggleCollapse,
  onNavigate,
  onOpenFeedback,
  isMobileDrawer = false,
  onCloseMobile,
}: SidebarProps) {
  const effectiveCollapsed = isMobileDrawer ? false : collapsed;
  const activeRoute: AppRoute = route === '/app' ? '/app/create' : route;

  const handleNav = (to: AppRoute) => {
    onNavigate(to);
    onCloseMobile?.();
  };

  return (
    <aside
      aria-label="Application sidebar"
      className={`flex h-full flex-col border-r border-[#E8E8E8] bg-white transition-[width] duration-200 dark:border-[#262628] dark:bg-[#0B0B0C] ${
        effectiveCollapsed ? 'w-[72px]' : 'w-[260px]'
      }`}
    >
      {/* Top: Logo + Collapse/Expand Toggle */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-[#E8E8E8] dark:border-[#262628] ${
          effectiveCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {!effectiveCollapsed ? (
          <a
            href="/app/create"
            onClick={(e) => {
              e.preventDefault();
              handleNav('/app/create');
            }}
            className="inline-flex items-center gap-2 whitespace-nowrap text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0A0A0A] dark:text-[#F5F5F5] dark:focus-visible:outline-[#F5F5F5]"
          >
            <Feather
              className="h-5 w-5 text-[#0A0A0A] dark:text-[#F5F5F5]"
              strokeWidth={2.2}
              aria-hidden="true"
            />
            <span className="font-display text-[17px] font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#F5F5F5]">
              Ebook AI
            </span>
          </a>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] focus-visible:outline-2 focus-visible:outline-[#0A0A0A] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
          >
            <Feather
              className="h-5 w-5 text-[#0A0A0A] dark:text-[#F5F5F5]"
              strokeWidth={2.2}
              aria-hidden="true"
            />
          </button>
        )}

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#0A0A0A] transition-colors hover:bg-[#F4F4F4] dark:text-[#F5F5F5] dark:hover:bg-[#1E1E22]"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          !effectiveCollapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#6B6B6B] transition-colors hover:bg-[#F4F4F4] hover:text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E22] dark:hover:text-[#F5F5F5]"
            >
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.9} />
            </button>
          )
        )}
      </div>

      {/* Expand button row when collapsed on desktop/tablet */}
      {!isMobileDrawer && effectiveCollapsed && (
        <div className="flex justify-center pt-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#6B6B6B] transition-colors hover:bg-[#F4F4F4] hover:text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E22] dark:hover:text-[#F5F5F5]"
          >
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>
      )}

      {/* Middle: Four Primary Features + Admin Feedback Inbox (when isAdmin) */}
      <nav aria-label="Workspace features" className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.to;
            return (
              <li key={item.to}>
                <a
                  href={item.to}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(item.to);
                  }}
                  title={effectiveCollapsed ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex h-10 items-center rounded-xl text-[14px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#F5F5F5] ${
                    effectiveCollapsed ? 'justify-center px-0' : 'gap-3 px-3'
                  } ${
                    isActive
                      ? 'bg-[#F4F4F4] font-semibold text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]'
                      : 'font-medium text-[#404040] hover:bg-[#FAFAFA] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#141416] dark:hover:text-[#F5F5F5]'
                  }`}
                >
                  <Icon
                    className="h-[18px] w-[18px] shrink-0 text-[#0A0A0A] dark:text-[#F5F5F5]"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  {!effectiveCollapsed && (
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  )}
                </a>
              </li>
            );
          })}

          {isAdmin && (
            <li className="pt-2">
              <div className="mb-2 border-t border-[#E8E8E8] dark:border-[#262628]" />
              <a
                href="/app/admin/feedback"
                onClick={(e) => {
                  e.preventDefault();
                  handleNav('/app/admin/feedback');
                }}
                title={effectiveCollapsed ? 'Admin Feedback' : undefined}
                aria-current={activeRoute === '/app/admin/feedback' ? 'page' : undefined}
                className={`flex h-10 items-center rounded-xl text-[14px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#0A0A0A] dark:focus-visible:outline-[#F5F5F5] ${
                  effectiveCollapsed ? 'justify-center px-0' : 'gap-3 px-3'
                } ${
                  activeRoute === '/app/admin/feedback'
                    ? 'bg-[#F4F4F4] font-semibold text-[#0A0A0A] dark:bg-[#1E1E22] dark:text-[#F5F5F5]'
                    : 'font-medium text-[#404040] hover:bg-[#FAFAFA] hover:text-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#141416] dark:hover:text-[#F5F5F5]'
                }`}
              >
                <Inbox
                  className="h-[18px] w-[18px] shrink-0 text-[#0A0A0A] dark:text-[#F5F5F5]"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                {!effectiveCollapsed && (
                  <span className="truncate whitespace-nowrap">Admin Feedback</span>
                )}
              </a>
            </li>
          )}
        </ul>
      </nav>

      {/* Bottom Area (Pinned: 1. Feedback, 2. Upgrade full-width button) */}
      <div className="shrink-0 border-t border-[#E8E8E8] bg-white p-3 dark:border-[#262628] dark:bg-[#0B0B0C]">
        <div className="space-y-2">
          {/* 1. Feedback */}
          <button
            type="button"
            onClick={() => {
              onCloseMobile?.();
              onOpenFeedback();
            }}
            title={effectiveCollapsed ? 'Feedback' : undefined}
            className={`flex h-10 w-full cursor-pointer items-center rounded-xl text-[14px] font-medium text-[#404040] transition-colors hover:bg-[#F4F4F4] hover:text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-[#0A0A0A] dark:text-[#A1A1AA] dark:hover:bg-[#1E1E22] dark:hover:text-[#F5F5F5] ${
              effectiveCollapsed ? 'justify-center px-0' : 'gap-3 px-3'
            }`}
          >
            <MessageSquare
              className="h-[18px] w-[18px] shrink-0 text-[#0A0A0A] dark:text-[#F5F5F5]"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            {!effectiveCollapsed && <span className="truncate">Feedback</span>}
          </button>

          {/* 2. Upgrade */}
          <button
            type="button"
            onClick={() => handleNav('/app/upgrade')}
            title={effectiveCollapsed ? 'Upgrade' : undefined}
            className={`flex h-10 w-full cursor-pointer items-center justify-center rounded-xl bg-[#0A0A0A] text-[14px] font-semibold text-white transition-colors duration-150 hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A0A0A] dark:bg-[#F5F5F5] dark:text-[#0A0A0A] dark:hover:bg-[#E5E5E5] ${
              effectiveCollapsed ? 'px-0' : 'gap-1.5 px-3'
            }`}
          >
            {effectiveCollapsed ? (
              <ArrowUpRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <>
                <span>Upgrade</span>
                <ArrowUpRight className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
