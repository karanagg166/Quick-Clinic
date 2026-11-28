"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useUserStore } from "@/store/userStore";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Stethoscope,
  ArrowRight,
  LogIn,
  LayoutDashboard,
  CalendarDays,
  MessageCircle,
  FileText,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import Footer from "@/components/general/Footer";
import Logo from "@/components/general/Logo";

const ParticlesBackground = dynamic(
  () => import("@/components/general/Particles"),
  { ssr: false }
);

export default function Home() {
  const { user, hasHydrated } = useUserStore();

  const dashboardHref =
    user?.role === "DOCTOR"
      ? "/doctor"
      : user?.role === "ADMIN"
      ? "/admin"
      : "/patient";

  const features = [
    {
      icon: Stethoscope,
      title: "Doctor Discovery",
      description:
        "Browse verified healthcare practitioners by specialty, consultation fees, and schedule availability.",
      color: "text-blue-600 dark:text-blue-400",
      bg: "bg-blue-500/10",
    },
    {
      icon: CalendarDays,
      title: "Appointment Management",
      description:
        "Book consultation slots with real-time availability holds, calendar sync, and status tracking.",
      color: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-500/10",
    },
    {
      icon: LayoutDashboard,
      title: "Dedicated Dashboards",
      description:
        "Tailored command centers for patients to track visits, doctors to manage slots, and admins to oversee operations.",
      color: "text-indigo-600 dark:text-indigo-400",
      bg: "bg-indigo-500/10",
    },
    {
      icon: MessageCircle,
      title: "Doctor-Patient Communication",
      description:
        "Authorized in-platform messaging between patients and their assigned doctors for coordinated care.",
      color: "text-amber-600 dark:text-amber-400",
      bg: "bg-amber-500/10",
    },
    {
      icon: FileText,
      title: "Medical Document Records",
      description:
        "Securely upload, organize, and view clinical records, prescriptions, and diagnostic reports.",
      color: "text-rose-600 dark:text-rose-400",
      bg: "bg-rose-500/10",
    },
    {
      icon: ShieldCheck,
      title: "Role-Specific Workflows",
      description:
        "Rigorous access controls ensuring patient data privacy, doctor schedule governance, and administrative audit logs.",
      color: "text-cyan-600 dark:text-cyan-400",
      bg: "bg-cyan-500/10",
    },
  ];

  return (
    <div className="relative flex min-h-screen flex-col bg-background text-foreground overflow-x-hidden">
      <ParticlesBackground />

      {/* Top Navigation */}
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <Logo />
          </Link>

          <div className="flex items-center gap-3">
            <Link
              href="/about"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors px-3 py-1.5"
            >
              About
            </Link>

            {hasHydrated && user ? (
              <Button
                asChild
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
              >
                <Link href={dashboardHref}>
                  <LayoutDashboard className="w-4 h-4 mr-1.5" aria-hidden="true" />
                  Dashboard
                </Link>
              </Button>
            ) : (
              <>
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="text-sm"
                >
                  <Link href="/auth/login">
                    <LogIn className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    Sign In
                  </Link>
                </Button>
                <Button
                  asChild
                  size="sm"
                  className="bg-primary text-primary-foreground shadow-sm"
                >
                  <Link href="/auth/signup">
                    <UserPlus className="w-4 h-4 mr-1.5" aria-hidden="true" />
                    Get Started
                  </Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative z-10 flex-1">
        <section className="px-4 py-16 sm:py-20 lg:py-24 max-w-5xl mx-auto text-center space-y-8">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border bg-muted/60 text-xs font-semibold text-primary mb-2">
              <Stethoscope className="w-3.5 h-3.5" aria-hidden="true" />
              Comprehensive Digital Healthcare Platform
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-balance">
              Modern Healthcare,{" "}
              <span className="text-emerald-700 dark:text-emerald-400">
                Connected Care
              </span>
            </h1>

            <p className="max-w-2xl mx-auto text-base sm:text-lg text-muted-foreground leading-relaxed">
              Discover verified doctors, book and manage consultations, access clinical documents,
              and communicate seamlessly through secure role-based portals.
            </p>
          </div>

          {/* Action Card / Buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            {hasHydrated && user ? (
              <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
                <Button
                  asChild
                  size="lg"
                  className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white shadow-md group px-6"
                >
                  <Link href={dashboardHref}>
                    <LayoutDashboard className="w-4 h-4 mr-2" aria-hidden="true" />
                    Go to {user.role === "DOCTOR" ? "Doctor" : user.role === "ADMIN" ? "Admin" : "Patient"} Dashboard
                    <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto text-muted-foreground hover:text-foreground"
                >
                  <Link href="/auth/login">Switch Account</Link>
                </Button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
                <Button
                  asChild
                  size="lg"
                  className="w-full sm:w-auto px-8 shadow-md group"
                >
                  <Link href="/auth/signup">
                    <UserPlus className="w-4 h-4 mr-2" aria-hidden="true" />
                    Get Started
                    <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto px-8"
                >
                  <Link href="/auth/login">
                    <LogIn className="w-4 h-4 mr-2" aria-hidden="true" />
                    Sign In
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </section>

        {/* Platform Capabilities Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              Designed for Patients, Doctors, and Administrators
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground text-pretty max-w-xl mx-auto">
              Everything needed to manage medical consultations and clinic operations in one unified environment.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title}>
                  <Card className="h-full border bg-card/90 backdrop-blur-sm transition-shadow duration-200 hover:shadow-md">
                    <CardHeader className="flex flex-row items-center gap-3 space-y-0 pb-3">
                      <div className={`w-9 h-9 rounded-lg shrink-0 ${feature.bg} ${feature.color} flex items-center justify-center`}>
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <CardTitle className="text-lg font-semibold leading-snug">{feature.title}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <CardDescription className="text-sm leading-relaxed text-muted-foreground">
                        {feature.description}
                      </CardDescription>
                    </CardContent>
                  </Card>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <div className="relative z-10 w-full mt-auto">
        <Footer />
      </div>
    </div>
  );
}
