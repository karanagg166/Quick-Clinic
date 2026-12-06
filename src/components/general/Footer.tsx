"use client";

import Link from "next/link";
import Logo from "@/components/general/Logo";
import { FaGithub, FaLinkedin, FaInstagram, FaXTwitter } from "react-icons/fa6";
import { Mail } from "lucide-react";

// Made by Karan Aggarwal & Harsh Mishra

const socialLinks = [
  { icon: FaGithub, href: "https://github.com/karanagg166", label: "GitHub" },
  { icon: FaLinkedin, href: "https://www.linkedin.com/in/karan-aggarwal-a13427276/", label: "LinkedIn" },
  { icon: FaInstagram, href: "https://www.instagram.com/karanagg_166/", label: "Instagram" },
  { icon: FaXTwitter, href: "https://x.com/Karanaggrawal1", label: "X (Twitter)" },
];

const linkClass =
  "text-muted-foreground underline-offset-4 transition-colors duration-150 hover:text-foreground hover:underline";

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t bg-background print:hidden">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[1.4fr_1fr_1fr]">
          <div className="max-w-sm space-y-3">
            <Logo />
            <p className="text-sm leading-relaxed text-muted-foreground">
              Book a doctor, keep prescriptions and reports in one private place, and message your doctor after the visit.
            </p>
          </div>

          <nav aria-label="Footer" className="space-y-3">
            <h2 className="font-sans text-sm font-semibold tracking-normal text-foreground">Quick Clinic</h2>
            <ul className="space-y-2 text-sm">
              <li><Link href="/" className={linkClass}>Home</Link></li>
              <li><Link href="/about" className={linkClass}>About Us</Link></li>
              <li><Link href="/auth/login" className={linkClass}>Login</Link></li>
              <li><Link href="/auth/signup" className={linkClass}>Sign Up</Link></li>
            </ul>
          </nav>

          <div className="space-y-3">
            <h2 className="font-sans text-sm font-semibold tracking-normal text-foreground">Contact the team</h2>
            <a href="mailto:aggarwalkaran241@gmail.com" className={`${linkClass} flex items-center gap-2 text-sm`}>
              <Mail className="size-4" aria-hidden="true" /> aggarwalkaran241@gmail.com
            </a>
            <ul className="flex gap-1">
              {socialLinks.map(({ icon: Icon, href, label }) => (
                <li key={label}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    title={label}
                    className="flex size-10 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
                  >
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t pt-6 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
          <p>© {currentYear} Quick Clinic. All rights reserved.</p>
          <p>
            Built by <span className="text-foreground">Karan Aggarwal</span> and{" "}
            <span className="text-foreground">Harsh Mishra</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
