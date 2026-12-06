'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SidebarItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  submenu?: { label: string; href: string }[];
}

interface AppSidebarProps {
  title: string;
  subtitle?: string;
  items: SidebarItem[];
  isSidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  /** The area's root route, matched exactly so it is not active on every child page. */
  rootHref: string;
}

/** Slide-over navigation drawer shared by every signed-in area. Escape or the backdrop closes it. */
export default function AppSidebar({ title, subtitle, items, isSidebarOpen, setSidebarOpen, rootHref }: AppSidebarProps) {
  const pathname = usePathname();
  const [expandedMenu, setExpandedMenu] = useState<string | null>(() => {
    const open = items.find((item) => item.submenu?.some((sub) => pathname === sub.href));
    return open?.label ?? null;
  });

  const isActive = (href: string) => (href === rootHref ? pathname === href : pathname === href || pathname.startsWith(href + '/'));

  useEffect(() => {
    if (!isSidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSidebarOpen, setSidebarOpen]);

  const rowClass = (active: boolean) =>
    cn(
      'flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm transition-colors duration-150',
      active ? "bg-accent font-semibold text-accent-foreground" : "text-foreground hover:bg-muted"
    );

  return (
    <>
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-[55] bg-black/30 animate-in fade-in duration-200"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label={title}
        aria-hidden={!isSidebarOpen}
        inert={!isSidebarOpen}
        className={cn(
          'fixed left-0 top-0 z-[60] h-full w-72 overflow-y-auto border-r bg-card',
          'transition-[transform,box-shadow] duration-300 [transition-timing-function:var(--ease-drawer)]',
          // The shadow only exists while open; a closed drawer's shadow would bleed onto the page edge.
          isSidebarOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full shadow-none'
        )}
      >
        <div className="flex h-16 items-center justify-between border-b px-5">
          <div>
            <h2 className="font-sans text-base font-semibold tracking-normal text-foreground">{title}</h2>
            {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="inline-flex size-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Close sidebar"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <nav className="p-3">
          <ul className="space-y-0.5">
            {items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              const hasSubmenu = Array.isArray(item.submenu) && item.submenu.length > 0;
              const open = expandedMenu === item.label;
              const submenuId = `submenu-${item.label.replace(/\W+/g, '-').toLowerCase()}`;

              return (
                <li key={item.label}>
                  <div className="flex items-center gap-1">
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => !hasSubmenu && setSidebarOpen(false)}
                      className={rowClass(active)}
                    >
                      <Icon className={cn('size-[18px] shrink-0', active ? 'text-primary' : 'text-muted-foreground')} />
                      <span>{item.label}</span>
                    </Link>
                    {hasSubmenu && (
                      <button
                        type="button"
                        onClick={() => setExpandedMenu(open ? null : item.label)}
                        aria-expanded={open}
                        aria-controls={submenuId}
                        aria-label={`${open ? 'Collapse' : 'Expand'} ${item.label}`}
                        className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <ChevronDown className={cn('size-4 transition-transform duration-200', open && 'rotate-180')} aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {hasSubmenu && open && (
                    <ul id={submenuId} className="my-1 ml-[22px] space-y-0.5 border-l pl-3">
                      {item.submenu!.map((sub) => {
                        const subActive = pathname === sub.href;
                        return (
                          <li key={sub.href}>
                            <Link
                              href={sub.href}
                              aria-current={subActive ? 'page' : undefined}
                              onClick={() => setSidebarOpen(false)}
                              className={cn(
                                'flex h-9 items-center rounded-md px-3 text-sm transition-colors duration-150',
                                subActive ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                              )}
                            >
                              {sub.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
}
