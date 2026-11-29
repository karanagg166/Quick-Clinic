"use client";

import Link from "next/link";
import { ArrowRight, LayoutDashboard, MapPin, ShieldCheck, Clock3, FileText, MessageCircle, CalendarCheck } from "lucide-react";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/button";
import Footer from "@/components/general/Footer";
import PublicHeader from "@/components/general/PublicHeader";

const steps = [
  {
    title: "Find the right doctor",
    body: "Filter by specialty, consultation fee, experience and distance from you. Every profile lists qualifications and the clinic city.",
  },
  {
    title: "Book an open slot",
    body: "Pick a time that is actually free. The slot is held for you while you pay online, or you can choose to pay at the clinic.",
  },
  {
    title: "Stay in touch after",
    body: "Message the doctor you saw, keep their prescription with your other records, and see every past visit in one list.",
  },
];

const patientPoints = [
  { icon: MapPin, text: "Doctors sorted by distance when you share your location" },
  { icon: CalendarCheck, text: "Upcoming visits, reschedules and cancellations in one list" },
  { icon: FileText, text: "Lab reports and prescriptions stored privately, searchable by date" },
  { icon: MessageCircle, text: "A chat thread with each doctor you have booked" },
];

const doctorPoints = [
  { icon: Clock3, text: "Set weekly hours once; slots are generated for you" },
  { icon: CalendarCheck, text: "Confirm, complete or mark no-shows from today's list" },
  { icon: FileText, text: "Open a patient's documents while they have a visit with you" },
  { icon: LayoutDashboard, text: "Earnings by day, week and month, with payout history" },
];

/** A preview of the real booking step, drawn with the app's own tokens. */
function BookingPreview() {
  const slots = [
    { time: "9:30", state: "booked" },
    { time: "10:00", state: "open" },
    { time: "10:30", state: "selected" },
    { time: "11:00", state: "open" },
    { time: "11:30", state: "booked" },
    { time: "12:00", state: "open" },
  ] as const;

  return (
    <div
      aria-label="Example of the booking screen: a doctor's open slots for one day, with 10:30 selected and held"
      role="img"
      className="relative mx-auto w-full max-w-md rounded-xl border bg-card p-5 shadow-lg sm:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-serif text-lg font-semibold text-foreground">Dr. Kavya Mehta</p>
          <p className="text-sm text-muted-foreground">General Physician · 14 years</p>
        </div>
        <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground">Example</span>
      </div>

      <div className="mt-5 flex items-center justify-between border-y py-3 text-sm">
        <span className="text-muted-foreground">Thursday, 4 December</span>
        <span className="font-medium tabular-nums text-foreground">₹600 fee</span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {slots.map((slot) => (
          <span
            key={slot.time}
            className={
              slot.state === "selected"
                ? "rounded-md border border-primary bg-primary py-2 text-center text-sm font-medium tabular-nums text-primary-foreground"
                : slot.state === "booked"
                ? "rounded-md border border-dashed py-2 text-center text-sm tabular-nums text-muted-foreground line-through decoration-muted-foreground/60"
                : "rounded-md border border-input py-2 text-center text-sm tabular-nums text-foreground"
            }
          >
            {slot.time}
          </span>
        ))}
      </div>

      <div className="mt-5 flex items-center gap-2 rounded-md bg-accent px-3 py-2.5 text-sm text-accent-foreground">
        <Clock3 className="size-4 shrink-0" aria-hidden="true" />
        10:30 is held for you while you pay.
      </div>
    </div>
  );
}

export default function Home() {
  const { user, hasHydrated } = useUserStore();
  const signedIn = hasHydrated && !!user;
  const dashboardHref = user?.role === "DOCTOR" ? "/doctor" : user?.role === "ADMIN" ? "/admin" : "/patient";
  const roleName = user?.role === "DOCTOR" ? "doctor" : user?.role === "ADMIN" ? "admin" : "patient";

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <PublicHeader />

      <main id="main" className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:px-8 lg:pb-24 lg:pt-20">
          <div className="max-w-xl">
            <h1 className="text-4xl leading-[1.08] text-foreground sm:text-5xl lg:text-[3.5rem]">
              Book a doctor near you, and keep every visit in one place.
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
              Search by specialty, fee and distance, pick a slot that is really open, and pay online or at the clinic.
              Your reports stay private: a doctor can open them only while you have a visit booked with them.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {signedIn ? (
                <>
                  <Button asChild size="lg" className="group">
                    <Link href={dashboardHref}>
                      Open your {roleName} dashboard
                      <ArrowRight className="transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link href="/auth/login">Switch Account</Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button asChild size="lg" className="group">
                    <Link href="/auth/signup">
                      Create a free account
                      <ArrowRight className="transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link href="/auth/login">Sign In</Link>
                  </Button>
                </>
              )}
            </div>
          </div>

          <BookingPreview />
        </section>

        {/* How a visit works */}
        <section aria-labelledby="how-heading" className="border-t bg-card">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <h2 id="how-heading" className="max-w-xl text-3xl text-foreground sm:text-4xl">
              How a visit works
            </h2>
            <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-10">
              {steps.map((step, i) => (
                <li key={step.title} className="border-t border-foreground/15 pt-5">
                  <span className="font-serif text-sm font-semibold tabular-nums text-clay">Step {i + 1}</span>
                  <h3 className="mt-2 text-lg font-semibold text-foreground">{step.title}</h3>
                  <p className="mt-2 leading-relaxed text-muted-foreground">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Patients and doctors */}
        <section aria-labelledby="roles-heading" className="border-t">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <h2 id="roles-heading" className="max-w-2xl text-3xl text-foreground sm:text-4xl">
              One clinic desk, seen from both sides
            </h2>
            <div className="mt-10 grid gap-10 md:grid-cols-2 md:gap-16">
              {[
                { title: "If you are a patient", points: patientPoints },
                { title: "If you are a doctor", points: doctorPoints },
              ].map((group) => (
                <div key={group.title}>
                  <h3 className="text-lg font-semibold text-foreground">{group.title}</h3>
                  <ul className="mt-4 divide-y border-y">
                    {group.points.map(({ icon: Icon, text }) => (
                      <li key={text} className="flex items-start gap-3 py-3.5">
                        <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                        <span className="text-foreground">{text}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="mt-10 max-w-2xl text-muted-foreground">
              Clinic admins get their own view for onboarding doctors and reviewing the activity log.
            </p>
          </div>
        </section>

        {/* Privacy and close */}
        <section aria-labelledby="privacy-heading" className="border-t bg-primary text-primary-foreground">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.3fr_1fr] lg:items-end lg:px-8 lg:py-20">
            <div>
              <ShieldCheck className="size-8 opacity-90" aria-hidden="true" />
              <h2 id="privacy-heading" className="mt-4 max-w-xl text-3xl sm:text-4xl">
                Your medical documents stay yours.
              </h2>
              <p className="mt-4 max-w-xl text-lg leading-relaxed">
                Files are kept in private storage, never on a public link. You decide what to upload, and you can rename
                or delete any of it at any time.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:justify-end">
              <Button asChild size="lg" variant="secondary">
                <Link href={signedIn ? dashboardHref : "/auth/signup"}>
                  {signedIn ? "Go to your dashboard" : "Create a free account"}
                </Link>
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
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
