"use client";

import Image from "next/image";
import type { IconType } from "react-icons";
import {
  SiNextdotjs,
  SiTypescript,
  SiTailwindcss,
  SiFastapi,
  SiPython,
  SiPostgresql,
  SiSocketdotio,
  SiDocker,
  SiLangchain,
  SiGithub,
  SiInstagram,
  SiLeetcode,
  SiCodeforces,
  SiCodechef,
  SiGeeksforgeeks,
  SiX,
} from "react-icons/si";
import { FaLinkedin } from "react-icons/fa";
import { Mail, Globe } from "lucide-react";

const stack: Array<{ area: string; items: Array<{ name: string; icon: IconType }> }> = [
  {
    area: "Web app",
    items: [
      { name: "Next.js", icon: SiNextdotjs },
      { name: "TypeScript", icon: SiTypescript },
      { name: "Tailwind CSS", icon: SiTailwindcss },
    ],
  },
  {
    area: "Server",
    items: [
      { name: "FastAPI", icon: SiFastapi },
      { name: "Python", icon: SiPython },
      { name: "Socket.IO", icon: SiSocketdotio },
    ],
  },
  {
    area: "Data",
    items: [{ name: "PostgreSQL", icon: SiPostgresql }],
  },
  {
    area: "Assistant",
    items: [{ name: "LangGraph", icon: SiLangchain }],
  },
  {
    area: "Delivery",
    items: [{ name: "Docker", icon: SiDocker }],
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <header className="max-w-2xl">
        <h1 className="text-4xl text-foreground sm:text-5xl">About Quick Clinic</h1>
        <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
          Quick Clinic is a booking and records app for small clinics. Patients find a doctor and book an open slot;
          doctors manage their hours, their day and their earnings; and the two can message each other after a visit.
          It is built and maintained by two developers.
        </p>
      </header>

      <section aria-labelledby="stack-heading" className="mt-16 border-t pt-10">
        <h2 id="stack-heading" className="text-2xl text-foreground sm:text-3xl">
          How it is built
        </h2>
        <dl className="mt-8 divide-y border-y">
          {stack.map(({ area, items }) => (
            <div key={area} className="grid gap-2 py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
              <dt className="text-sm font-medium text-muted-foreground">{area}</dt>
              <dd className="flex flex-wrap gap-x-6 gap-y-2">
                {items.map(({ name, icon: Icon }) => (
                  <span key={name} className="inline-flex items-center gap-2 text-foreground">
                    <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                    {name}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="team-heading" className="mt-16 border-t pt-10">
        <h2 id="team-heading" className="text-2xl text-foreground sm:text-3xl">
          Project Contributors
        </h2>
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <ContributorCard
            name="Karan Aggarwal"
            role="Full-Stack Developer | Lead Architect | DevOps"
            bio="Built the end-to-end architecture, the backend services, the deployment pipeline and the system design for Quick Clinic."
            instagram="https://www.instagram.com/karanagg_166/"
            linkedin="https://www.linkedin.com/in/karan-aggarwal-a13427276/"
            github="https://github.com/karanagg166"
            portfolio="https://portfolio-kappa-bay-76.vercel.app/"
            mail="aggarwalkaran241@gmail.com"
            codeforces="https://codeforces.com/profile/KaranCipherKnight"
            leetcode="https://leetcode.com/u/aggarwalkaran241/"
            codechef="https://www.codechef.com/users/code_rush03"
            geeksforgeeks="https://www.geeksforgeeks.org/profile/aggarwalkaran241"
            x="https://x.com/Karanaggrawal1"
            image="/images/karan.jpg"
          />
          <ContributorCard
            name="Harsh Mishra"
            role="Full-Stack Developer | Frontend Specialist"
            bio="Responsible for UI and UX design, the frontend implementation and the component architecture."
          />
        </div>
      </section>
    </div>
  );
}

interface ContributorProps {
  name: string;
  role: string;
  bio: string;
  instagram?: string;
  linkedin?: string;
  github?: string;
  portfolio?: string;
  mail?: string;
  codeforces?: string;
  leetcode?: string;
  codechef?: string;
  geeksforgeeks?: string;
  x?: string;
  image?: string;
}

function ContributorCard({ name, role, bio, image, mail, ...links }: ContributorProps) {
  const isValidUrl = (url?: string) => Boolean(url && url.trim() !== "" && url !== "#");
  const initials = name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2);

  const socials: Array<{ href?: string; label: string; icon: IconType | typeof Globe; external?: boolean }> = [
    { href: links.github, label: "GitHub", icon: SiGithub },
    { href: links.linkedin, label: "LinkedIn", icon: FaLinkedin },
    { href: links.instagram, label: "Instagram", icon: SiInstagram },
    { href: links.x, label: "X (Twitter)", icon: SiX },
    { href: links.portfolio, label: "Portfolio", icon: Globe },
    { href: mail ? `mailto:${mail}` : undefined, label: "Email", icon: Mail, external: false },
    { href: links.leetcode, label: "LeetCode", icon: SiLeetcode },
    { href: links.codeforces, label: "CodeForces", icon: SiCodeforces },
    { href: links.codechef, label: "CodeChef", icon: SiCodechef },
    { href: links.geeksforgeeks, label: "GeeksForGeeks", icon: SiGeeksforgeeks },
  ];

  return (
    <article className="flex gap-5 rounded-xl border bg-card p-5 sm:p-6">
      {image ? (
        <div className="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-muted sm:h-32 sm:w-24">
          <Image src={image} alt={name} fill sizes="96px" className="object-cover" />
        </div>
      ) : (
        <span
          aria-hidden="true"
          className="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-accent font-serif text-2xl font-semibold text-accent-foreground sm:h-32 sm:w-24"
        >
          {initials}
        </span>
      )}
      <div className="min-w-0">
        <h3 className="text-lg font-semibold text-foreground">{name}</h3>
        <p className="mt-0.5 text-sm text-primary">{role}</p>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{bio}</p>
        <ul className="-ml-2 mt-3 flex flex-wrap">
          {socials
            .filter((s) => isValidUrl(s.href))
            .map(({ href, label, icon: Icon, external = true }) => (
              <li key={label}>
                <a
                  href={href}
                  {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  title={label}
                  aria-label={label}
                  className="flex size-10 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
                >
                  <Icon className="size-[18px]" aria-hidden="true" />
                </a>
              </li>
            ))}
        </ul>
      </div>
    </article>
  );
}
