import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function UnauthorizedPage() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col justify-center px-4 py-16 sm:px-6">
      <ShieldAlert className="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="mt-4 text-3xl text-foreground sm:text-4xl">This page is for a different account type.</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
        You are signed in, but your role does not have access here (Error 403). If you have a patient and a doctor account,
        sign out and sign in with the other one.
      </p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Button asChild size="lg">
          <Link href="/">Go back home</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/auth/login">Sign in again</Link>
        </Button>
      </div>
    </div>
  );
}
