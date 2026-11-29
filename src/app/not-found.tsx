import Link from "next/link";
import { Button } from "@/components/ui/button";
import Footer from "@/components/general/Footer";
import PublicHeader from "@/components/general/PublicHeader";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader />
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <h1 className="text-3xl text-foreground sm:text-4xl">We could not find that page.</h1>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          The link may be old, or the page may have moved. Your appointments and records are safe; they are one click away
          from your dashboard.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/">Go to the home page</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/auth/login">Sign In</Link>
          </Button>
        </div>
      </main>
      <Footer />
    </div>
  );
}
