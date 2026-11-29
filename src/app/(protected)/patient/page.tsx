"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, MessageCircle, FileText, Stethoscope, Compass, ArrowRight } from "lucide-react";
import { useUserStore } from "@/store/userStore";
import UpcomingAppointmentsSection from "@/components/patient/upcomingAppointmentsSection";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/general/PageHeader";
import StatStrip from "@/components/general/StatStrip";

interface StatsData {
  upcomingAppointments: number;
  assignedDoctors: number;
  pendingApprovals: number;
  completedAppointments?: number;
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const shortcuts = [
  { href: "/patient/findDoctors", icon: Stethoscope, title: "Find a doctor", desc: "Search by specialty, fee or distance" },
  { href: "/patient/medical-documents", icon: FileText, title: "Medical documents", desc: "Upload a report or prescription" },
  { href: "/patient/chat", icon: MessageCircle, title: "Messages", desc: "Write to a doctor you have booked" },
  { href: "/patient/assistant", icon: Compass, title: "AI Care Assistant", desc: "Ask about slots and clinic details" },
];

export default function PatientDashboard() {
  const { user, patientId } = useUserStore();
  const [statsData, setStatsData] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!patientId) {
      setLoading(false);
      return;
    }

    const fetchStats = async () => {
      try {
        const res = await fetch(`/api/patients/${patientId}/stats`);
        if (res.ok) {
          const data = await res.json();
          setStatsData(data);
        }
      } catch (error) {
        console.error("Failed to fetch stats:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, [patientId]);

  const firstName = user?.name?.split(" ")[0] || "there";
  const pending = statsData?.pendingApprovals ?? 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title={`${greeting()}, ${firstName}`}
        description="Your next visits, your doctors and your records, in one place."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/patient/findDoctors">
                <Stethoscope aria-hidden="true" /> Find Doctors
              </Link>
            </Button>
            <Button asChild>
              <Link href="/patient/appointments">
                <CalendarDays aria-hidden="true" /> View Appointments
              </Link>
            </Button>
          </>
        }
      />

      <StatStrip
        loading={loading}
        items={[
          { label: "Upcoming visits", value: statsData?.upcomingAppointments ?? 0, href: "/patient/appointments" },
          { label: "Your doctors", value: statsData?.assignedDoctors ?? 0, href: "/patient/chat" },
          {
            label: "Awaiting confirmation",
            value: pending,
            hint: pending > 0 ? "The doctor will confirm soon" : undefined,
          },
          { label: "Completed visits", value: statsData?.completedAppointments ?? 0 },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-lg">Upcoming Appointments</CardTitle>
              <CardDescription className="mt-1">Confirmed and pending visits, soonest first.</CardDescription>
            </div>
            <Button asChild variant="link" size="sm">
              <Link href="/patient/appointments">
                View all <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            <UpcomingAppointmentsSection />
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-lg">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="px-3">
            <ul className="space-y-0.5">
              {shortcuts.map(({ href, icon: Icon, title, desc }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="group flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors duration-150 hover:bg-muted"
                  >
                    <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">{title}</span>
                      <span className="block text-xs text-muted-foreground">{desc}</span>
                    </span>
                    <ArrowRight
                      className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
