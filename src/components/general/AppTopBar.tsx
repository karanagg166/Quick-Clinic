'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Menu } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { cn } from '@/lib/utils';
import Avatar from '@/components/general/Avatar';
import Logo from '@/components/general/Logo';
import NotificationMenu from '@/components/general/NotificationMenu';
import ThemeToggle from '@/components/general/ThemeToggle';

export interface TopBarLink {
  href: string;
  label: string;
  /** Hide below this breakpoint so the bar never wraps. Defaults to `lg`. */
  from?: 'lg' | 'xl';
}

interface AppTopBarProps {
  homeHref: string;
  /** Label for the role's area, read to screen readers next to the logo. */
  areaLabel: string;
  links: TopBarLink[];
  profileHref?: string;
  fallbackName: string;
  isSidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  /** Role-specific controls shown before notifications (for example the doctor's balance). */
  extra?: React.ReactNode;
  showNotifications?: boolean;
}

/** The fixed bar at the top of every signed-in page. Shared by the patient, doctor and admin areas. */
export default function AppTopBar({
  homeHref,
  areaLabel,
  links,
  profileHref,
  fallbackName,
  isSidebarOpen,
  setSidebarOpen,
  extra,
  showNotifications = true,
}: AppTopBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const logout = useUserStore((state) => state.logout);
  const user = useUserStore((state) => state.user);

  const isActive = (href: string) => (href === homeHref ? pathname === href : pathname === href || pathname.startsWith(href + '/'));

  const handleLogout = async () => {
    try {
      await fetch('/api/user/logout', { method: 'POST', credentials: 'include' });
    } catch (err) {
      console.error('Logout failed', err);
    }
    logout();
    router.push('/auth/login');
  };

  const iconButton =
    'inline-flex size-10 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground';

  return (
    <nav
      aria-label={`${areaLabel} navigation`}
      className="fixed inset-x-0 top-0 z-50 flex h-16 items-center justify-between gap-2 border-b bg-card px-2 print:hidden text-foreground sm:px-4 lg:px-6"
    >
      <div className="flex min-w-0 items-center gap-1 sm:gap-3">
        <button
          type="button"
          onClick={() => setSidebarOpen(!isSidebarOpen)}
          className={iconButton}
          aria-label="Toggle sidebar"
          aria-expanded={isSidebarOpen}
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
        <Link href={homeHref} className="rounded-md" aria-label={`Quick Clinic, ${areaLabel} home`}>
          <Logo />
        </Link>

        <ul className="ml-4 hidden items-center gap-1 lg:flex">
          {links.map((link) => {
            const active = isActive(link.href);
            return (
              <li key={link.href} className={link.from === 'xl' ? 'hidden xl:block' : undefined}>
                <Link
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex h-10 items-center rounded-md px-3 text-sm font-medium transition-colors duration-150',
                    active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {link.label}
                  {active && <span aria-hidden="true" className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-primary" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        {extra}
        <ThemeToggle className="hidden sm:inline-flex" />
        {showNotifications && <NotificationMenu />}

        {profileHref ? (
          <Link
            href={profileHref}
            className="ml-1 flex items-center gap-2 rounded-md p-1 transition-colors duration-150 hover:bg-muted sm:px-2"
          >
            <span aria-hidden="true">
              <Avatar src={user?.profileImageUrl} name={user?.name || fallbackName} size="sm" />
            </span>
            <span className="sr-only max-w-[140px] truncate text-sm font-medium text-foreground xl:not-sr-only xl:block">
              {user?.name || fallbackName}
            </span>
            <span className="sr-only">, profile</span>
          </Link>
        ) : null}

        <button type="button" onClick={handleLogout} className={iconButton} title="Logout" aria-label="Logout">
          <LogOut className="size-[18px]" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
