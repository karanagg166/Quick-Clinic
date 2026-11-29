"use client";

import Link from "next/link";
import { LayoutDashboard } from "lucide-react";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/button";
import Logo from "@/components/general/Logo";
import ThemeToggle from "@/components/general/ThemeToggle";

/** Header for the public pages (home, about, sign in, sign up). */
export default function PublicHeader() {
  const { user, hasHydrated } = useUserStore();
  const dashboardHref = user?.role === "DOCTOR" ? "/doctor" : user?.role === "ADMIN" ? "/admin" : "/patient";

  return (
    <header className="sticky top-0 z-30 border-b bg-background">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label="Quick Clinic home" className="rounded-md">
          <Logo />
        </Link>

        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          <Link
            href="/about"
            className="hidden rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground sm:inline-flex"
          >
            About
          </Link>
          <ThemeToggle />
          {hasHydrated && user ? (
            <Button asChild size="sm">
              <Link href={dashboardHref}>
                <LayoutDashboard aria-hidden="true" />
                Dashboard
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/auth/login">Sign In</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/auth/signup">Create account</Link>
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
