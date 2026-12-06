"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUserStore } from "@/store/userStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, UserRound, Stethoscope, ShieldCheck } from "lucide-react";
import { showToast } from "@/lib/toast";
import { safeNextPath } from "@/lib/route-access";

const DEMO_ROLES = [
  { email: "patient@gmail.com", label: "Patient", icon: UserRound },
  { email: "doctor@gmail.com", label: "Doctor", icon: Stethoscope },
  { email: "admin@gmail.com", label: "Admin", icon: ShieldCheck },
] as const;

const IS_DEV = process.env.NODE_ENV !== "production";

export default function Home() {
  const router = useRouter();
  const setUser = useUserStore((state) => state.setUser);
  const [email, setEmail] = useState(IS_DEV ? "patient@gmail.com" : "");
  const [password, setPassword] = useState(IS_DEV ? "karan166" : "");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleRoleSelect = (roleEmail: string) => {
    setEmail(roleEmail);
    if (IS_DEV) {
      setPassword("karan166");
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    try {
      const response = await fetch("/api/user/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          email,
          password,
        }),
      });

      const data = await response.json();

      const { user, patientId, doctorId } = data;

      if (response.ok && user) {
        // Set user in store with patientId or doctorId based on role
        if (user.role === "DOCTOR") {
          setUser(user, undefined, doctorId);
        } else if (user.role === "PATIENT") {
          setUser(user, patientId, undefined);
        } else {
          setUser(user);
        }
        // Return to the page that asked for sign-in, if it belongs to this role.
        const requested = new URLSearchParams(window.location.search).get("next");
        router.push(safeNextPath(requested, user.role));
      } else {
        showToast.error(data.error || "That email and password do not match an account.");
        setSubmitting(false);
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "An unknown error occurred";
      console.error("Login Error:", errorMessage);
      showToast.error("We could not reach the server. Check your connection and try again.");
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-start justify-center px-4 py-12 sm:items-center sm:py-16">
      <div className="w-full max-w-sm">
        <h1 className="text-3xl text-foreground">Sign in</h1>
        <p className="mt-2 text-muted-foreground">Welcome back. Use the email you registered with.</p>

        <fieldset className="mt-8">
          <legend className="text-sm font-medium text-foreground">Try a demo account</legend>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg border bg-muted p-1">
            {DEMO_ROLES.map(({ email: roleEmail, label, icon: Icon }) => {
              const active = email === roleEmail;
              return (
                <button
                  key={roleEmail}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleRoleSelect(roleEmail)}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-[color,background-color,box-shadow] duration-150 ${
                    active
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <form onSubmit={handleLogin} className="mt-6 flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-0 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          <Button type="submit" size="lg" className="mt-1 w-full" disabled={submitting}>
            {submitting ? "Signing in..." : "Login"}
          </Button>
        </form>

        <p className="mt-6 text-sm text-muted-foreground">
          New to Quick Clinic?{" "}
          <Link href="/auth/signup" className="font-medium text-primary underline underline-offset-4 hover:no-underline">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
