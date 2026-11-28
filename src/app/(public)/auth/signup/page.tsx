"use client";

import dynamic from "next/dynamic";
import { SignupForm } from "@/components/auth/SignupForm";

const ParticlesBackground = dynamic(
  () => import("@/components/general/Particles"),
  { ssr: false }
);

export default function Signup() {
  return (
    <main className="relative min-h-screen flex items-center justify-center bg-background px-4 py-10 overflow-hidden">
      <ParticlesBackground />

      <div className="relative z-10 w-full max-w-2xl">
        <SignupForm />
      </div>
    </main>
  );
}
