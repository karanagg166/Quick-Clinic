"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUserStore } from "@/store/userStore";
import { Card, CardContent, CardHeader, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, LogIn, Mail, Lock } from "lucide-react";
import dynamic from "next/dynamic";
import { showToast } from "@/lib/toast";

const ParticlesBackground = dynamic(
  () => import("@/components/general/Particles"),
  { ssr: false }
);

const IS_DEV = process.env.NODE_ENV !== "production";

export default function Home() {
  const router = useRouter();
  const setUser = useUserStore((state) => state.setUser);
  const [email, setEmail] = useState(IS_DEV ? "patient@gmail.com" : "");
  const [password, setPassword] = useState(IS_DEV ? "karan166" : "");
  const [showPassword, setShowPassword] = useState(false);

  const handleRoleSelect = (roleEmail: string) => {
    setEmail(roleEmail);
    if (IS_DEV) {
      setPassword("karan166");
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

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

      if (response.ok) {
        // Set user in store with patientId or doctorId based on role
        if (user.role === "DOCTOR") {
          setUser(user, undefined, doctorId);
          router.push("/doctor");
        } else if (user.role === "PATIENT") {
          setUser(user, patientId, undefined);
          router.push("/patient");
        } else if (user.role === "ADMIN") {
          setUser(user);
          router.push("/admin");
        }
      } else {
        showToast.error(data.error || "Login failed");
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "An unknown error occurred";
      console.error("Login Error:", errorMessage);
      showToast.error("Login error: " + errorMessage);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-background px-4 py-10 overflow-hidden">
      <ParticlesBackground />
      
      <div className="relative z-10 w-full max-w-md">
        <Card className="border shadow-lg backdrop-blur-sm bg-card/95">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-2">
              <LogIn className="w-6 h-6 text-primary" aria-hidden="true" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight leading-none">Welcome Back</h1>
            <CardDescription className="text-base">
              Select your role or enter credentials to sign in
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Quick Role Selector */}
            <div className="grid grid-cols-3 gap-2 p-1.5 bg-muted/60 rounded-xl mb-5 border">
              <button
                type="button"
                onClick={() => handleRoleSelect("patient@gmail.com")}
                className={`py-2 px-2.5 rounded-lg text-xs font-semibold flex flex-col items-center gap-1 transition-[color,background-color,box-shadow] duration-150 ease-out ${
                  email === "patient@gmail.com"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/60"
                }`}
              >
                <span className="text-base" aria-hidden="true">🩺</span>
                <span>Patient</span>
              </button>
              <button
                type="button"
                onClick={() => handleRoleSelect("doctor@gmail.com")}
                className={`py-2 px-2.5 rounded-lg text-xs font-semibold flex flex-col items-center gap-1 transition-[color,background-color,box-shadow] duration-150 ease-out ${
                  email === "doctor@gmail.com"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/60"
                }`}
              >
                <span className="text-base" aria-hidden="true">👨‍⚕️</span>
                <span>Doctor</span>
              </button>
              <button
                type="button"
                onClick={() => handleRoleSelect("admin@gmail.com")}
                className={`py-2 px-2.5 rounded-lg text-xs font-semibold flex flex-col items-center gap-1 transition-[color,background-color,box-shadow] duration-150 ease-out ${
                  email === "admin@gmail.com"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/60"
                }`}
              >
                <span className="text-base" aria-hidden="true">🛡️</span>
                <span>Admin</span>
              </button>
            </div>

            <form onSubmit={handleLogin} className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Label htmlFor="email" className="flex items-center gap-2">
                  <Mail className="w-4 h-4" aria-hidden="true" />
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="transition-[border-color,box-shadow] duration-150"
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="password" className="flex items-center gap-2">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="pr-11 transition-[border-color,box-shadow] duration-150"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-0 top-1/2 -translate-y-1/2 h-11 w-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <div>
                <Button type="submit" size="lg" className="w-full mt-2 group">
                  <LogIn className="w-4 h-4 mr-2 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
                  Login
                </Button>
              </div>
            </form>

            <p className="text-center mt-5 text-sm text-muted-foreground">
              Don&apos;t have an account?{" "}
              <Link
                href="/auth/signup"
                className="font-semibold text-primary underline-offset-4 hover:underline"
              >
                Sign up
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
