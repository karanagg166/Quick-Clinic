"use client";

import { MapPin, Navigation, GraduationCap, Briefcase, IndianRupee } from "lucide-react";
import Link from "next/link";
import type { Doctor } from "@/types/doctor";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Avatar from "@/components/general/Avatar";
import { doctorDisplayName, formatRupees, humanizeEnum } from "@/lib/utils";

/** One search result: who the doctor is, what a visit costs, where they practise. */
export default function DoctorCard({ doctor }: { doctor: Doctor }) {
  const gender = doctor.gender ? doctor.gender.charAt(0) + doctor.gender.slice(1).toLowerCase() : null;
  const facts = [
    { icon: Briefcase, text: doctor.experience !== undefined ? `${doctor.experience} years experience` : null },
    { icon: IndianRupee, text: doctor.fees !== undefined ? `${formatRupees(doctor.fees)} per visit` : null },
    { icon: MapPin, text: [doctor.city, doctor.state].filter(Boolean).join(", ") || null },
    {
      icon: Navigation,
      text:
        doctor.distanceKm !== undefined && doctor.durationMinutes !== undefined
          ? `${doctor.distanceKm} km away · about ${doctor.durationMinutes} min`
          : null,
    },
    {
      icon: GraduationCap,
      text: doctor.qualifications?.length ? doctor.qualifications.join(", ") : "No qualifications listed",
      muted: !doctor.qualifications?.length,
    },
  ];

  return (
    <Card className="gap-4 transition-[border-color] duration-150 hover:border-input">
      <div className="flex items-start gap-4 px-6">
        <Avatar src={doctor.profileImageUrl} name={doctor.name} size="md" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-serif text-lg font-semibold text-foreground">{doctorDisplayName(doctor.name)}</h2>
          <p className="text-sm text-muted-foreground">{humanizeEnum(doctor.specialty)}</p>
          {(doctor.age || gender) && (
            <p className="text-xs text-muted-foreground">
              {[gender, doctor.age ? `${doctor.age} yrs` : null].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
      </div>
      <CardContent>
        <ul className="space-y-2 text-sm">
          {facts
            .filter((fact) => fact.text)
            .map(({ icon: Icon, text, muted }) => (
              <li key={String(text)} className="flex items-start gap-2.5">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className={muted ? "text-muted-foreground" : "text-foreground"}>{text}</span>
              </li>
            ))}
        </ul>
      </CardContent>
      <CardFooter className="mt-auto">
        <Button asChild variant="outline" className="w-full">
          <Link href={`/patient/doctor/${doctor.id}`}>View Profile</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
