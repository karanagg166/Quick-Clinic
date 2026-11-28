"use client";

import Image from "next/image";
import {
  SiNextdotjs,
  SiTypescript,
  SiTailwindcss,
  SiPrisma,
  SiPostgresql,
  SiSocketdotio,
  SiNodedotjs,
  SiDocker,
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-background p-6 md:p-10">

      {/* PAGE HEADER */}
      <div className="max-w-4xl mx-auto mb-12">
        <h1 className="text-4xl md:text-5xl font-semibold text-center mb-4 text-foreground">
          About Quick Clinic
        </h1>
        <p className="text-center text-muted-foreground max-w-3xl mx-auto text-base md:text-lg">
          Quick Clinic is a modern healthcare platform built to simplify doctor–patient interactions.
          From real-time chat to appointment scheduling, we deliver a seamless, secure, and scalable experience using cutting-edge technologies.
        </p>
      </div>

      {/* TECH STACK SECTION */}
      <TechStackSection />

      {/* CONTRIBUTORS SECTION */}
      <ContributorsSection />

    </main>
  );
}

/* -------------------------------------------------------------------------- */
/*                                TECH SECTION                                 */
/* -------------------------------------------------------------------------- */

function TechStackSection() {
  return (
    <section className="max-w-6xl mx-auto mb-16">
      <h2 className="text-3xl md:text-4xl font-semibold mb-8 text-foreground text-center">
        Technologies Used
      </h2>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">

        <TechCard icon={<SiNextdotjs size={40} aria-hidden="true" />} name="Next.js" />
        <TechCard icon={<SiTypescript size={40} color="#3178C6" aria-hidden="true" />} name="TypeScript" />
        <TechCard icon={<SiTailwindcss size={40} color="#38BDF8" aria-hidden="true" />} name="Tailwind CSS" />
        <TechCard icon={<SiPrisma size={40} aria-hidden="true" />} name="Prisma ORM" />
        <TechCard icon={<SiPostgresql size={40} color="#336791" aria-hidden="true" />} name="PostgreSQL" />

        <TechCard icon={<SiSocketdotio size={40} aria-hidden="true" />} name="Socket.IO" />
        <TechCard icon={<SiNodedotjs size={40} color="#3C873A" aria-hidden="true" />} name="Node.js" />
        <TechCard icon={<SiDocker size={40} color="#0db7ed" aria-hidden="true" />} name="Docker" />

      </div>
    </section>
  );
}

function TechCard({ icon, name }: { icon: any; name: string }) {
  return (
    <Card className="flex flex-col items-center p-6 hover:shadow-md transition-shadow border">
      <CardContent className="flex flex-col items-center p-0">
        <div className="text-4xl mb-3 text-muted-foreground">{icon}</div>
        <p className="text-sm font-medium text-foreground">{name}</p>
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/*                           CONTRIBUTORS SECTION                               */
/* -------------------------------------------------------------------------- */

function ContributorsSection() {
  return (
    <section className="max-w-6xl mx-auto mb-16">
      <h2 className="text-3xl md:text-4xl font-semibold mb-8 text-foreground text-center">
        Project Contributors
      </h2>

      <div className="grid sm:grid-cols-2 lg:grid-cols-2 gap-6 max-w-4xl mx-auto">

        {/* ---------------------- KARAN AGGARWAL ---------------------- */}
        <ContributorCard
          name="Karan Aggarwal"
          role="Full-Stack Developer | Lead Architect | DevOps"
          bio="Built the end-to-end architecture, backend microservices, devops pipeline, and system design for Quick Clinic."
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

        {/* ---------------------- HARSH MISHRA ---------------------- */}
        <ContributorCard
          name="Harsh Mishra"
          role="Full-Stack Developer | Frontend Specialist"
          bio="Responsible for UI/UX design, frontend implementation, and component architecture."
        />
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*                           CONTRIBUTOR CARD                                   */
/* -------------------------------------------------------------------------- */


function ContributorCard({
  name,
  role,
  bio,
  instagram,
  linkedin,
  github,
  portfolio,
  mail,
  codeforces,
  leetcode,
  codechef,
  geeksforgeeks,
  x,
  image,
}: any) {
  const isValidUrl = (url?: string) => Boolean(url && url.trim() !== "" && url !== "#");

  return (
    <Card className="hover:shadow-md transition-shadow border overflow-hidden">
      {image && (
        <div className="w-full h-64 bg-muted relative">
          <Image
            src={image}
            alt={name}
            fill
            sizes="(max-width: 768px) 100vw, 448px"
            className="object-contain"
          />
        </div>
      )}
      <CardHeader>
        <CardTitle className="text-xl font-semibold text-foreground">
          {name}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-sm font-medium text-primary">{role}</p>
        <p className="text-muted-foreground text-sm mb-6">{bio}</p>
        <div className="flex flex-wrap gap-3 text-lg">
          {isValidUrl(github) && <a href={github} target="_blank" rel="noopener noreferrer" title="GitHub" aria-label="GitHub"><SiGithub aria-hidden="true" /></a>}
          {isValidUrl(linkedin) && <a href={linkedin} target="_blank" rel="noopener noreferrer" title="LinkedIn" aria-label="LinkedIn"><FaLinkedin color="#0A66C2" aria-hidden="true" /></a>}
          {isValidUrl(instagram) && <a href={instagram} target="_blank" rel="noopener noreferrer" title="Instagram" aria-label="Instagram"><SiInstagram color="#E1306C" aria-hidden="true" /></a>}
          {isValidUrl(x) && <a href={x} target="_blank" rel="noopener noreferrer" title="X (Twitter)" aria-label="X (Twitter)"><SiX aria-hidden="true" /></a>}
          {isValidUrl(portfolio) && <a href={portfolio} target="_blank" rel="noopener noreferrer" title="Portfolio" aria-label="Portfolio"><Globe aria-hidden="true" /></a>}
          {isValidUrl(mail) && <a href={`mailto:${mail}`} title="Email" aria-label="Email"><Mail aria-hidden="true" /></a>}
          {isValidUrl(leetcode) && <a href={leetcode} target="_blank" rel="noopener noreferrer" title="LeetCode" aria-label="LeetCode"><SiLeetcode color="#FFA116" aria-hidden="true" /></a>}
          {isValidUrl(codeforces) && <a href={codeforces} target="_blank" rel="noopener noreferrer" title="CodeForces" aria-label="CodeForces"><SiCodeforces color="#1F8ACB" aria-hidden="true" /></a>}
          {isValidUrl(codechef) && <a href={codechef} target="_blank" rel="noopener noreferrer" title="CodeChef" aria-label="CodeChef"><SiCodechef color="#5B4638" aria-hidden="true" /></a>}
          {isValidUrl(geeksforgeeks) && <a href={geeksforgeeks} target="_blank" rel="noopener noreferrer" title="GeeksForGeeks" aria-label="GeeksForGeeks"><SiGeeksforgeeks color="#2F8D46" aria-hidden="true" /></a>}
        </div>
      </CardContent>
    </Card>
  );
}
