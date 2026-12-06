"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/button";
import { homeForRole } from "@/lib/route-access";

/** Signed-in state comes from the persisted store, so only these buttons hydrate on the client. */
function useSignedInHome() {
  const { user, hasHydrated } = useUserStore();
  const signedIn = hasHydrated && !!user;
  const roleName = user?.role === "DOCTOR" ? "doctor" : user?.role === "ADMIN" ? "admin" : "patient";
  return { signedIn, home: homeForRole(user?.role), roleName };
}

export function HeroActions() {
  const { signedIn, home, roleName } = useSignedInHome();
  return (
    <div className="mt-8 flex flex-col gap-3 sm:flex-row">
      <Button asChild size="lg" className="group">
        <Link href={signedIn ? home : "/auth/signup"}>
          {signedIn ? `Open your ${roleName} dashboard` : "Create a free account"}
          <ArrowRight className="transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </Button>
      <Button asChild variant="outline" size="lg">
        <Link href="/auth/login">{signedIn ? "Switch account" : "Sign in"}</Link>
      </Button>
    </div>
  );
}

export function ClosingActions() {
  const { signedIn, home } = useSignedInHome();
  return (
    <div className="flex flex-col gap-3 sm:flex-row lg:justify-end">
      <Button asChild size="lg" variant="secondary">
        <Link href={signedIn ? home : "/auth/signup"}>{signedIn ? "Go to your dashboard" : "Create a free account"}</Link>
      </Button>
      <Button
        asChild
        size="lg"
        variant="outline"
        className="border-primary-foreground/50 bg-transparent text-primary-foreground hover:bg-primary-foreground/10"
      >
        <Link href="/about">About the project</Link>
      </Button>
    </div>
  );
}
