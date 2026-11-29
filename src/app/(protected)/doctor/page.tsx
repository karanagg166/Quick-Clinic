'use client';

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Clock3, PlusCircle, MessageCircle, FileText, Wallet, Compass, ArrowRight } from "lucide-react";
import { useUserStore } from "@/store/userStore";
import TodaysAppointmentSection from "@/components/doctor/todaysAppointmentSection";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/general/PageHeader";
import StatStrip from "@/components/general/StatStrip";
import { formatRupees } from "@/lib/utils";

interface StatsData {
  todayAppointments: number;
  activePatients: number;
  pendingConsults: number;
  monthlyEarnings: number;
}

export default function DoctorDashboard() {
  const { user, doctorId } = useUserStore();
  const [statsData, setStatsData] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!doctorId) {
      setLoading(false);
      return;
    }

    const fetchStats = async () => {
      try {
        const res = await fetch(`/api/doctors/${doctorId}/stats`);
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
  }, [doctorId]);

  const lastName = user?.name?.replace(/^dr\.?\s*/i, "").split(" ").slice(-1)[0];

  const shortcuts = [
    { href: "/doctor/schedule", icon: CalendarDays, title: "Manage schedule", desc: "Weekly hours, slots and days off" },
    { href: "/doctor/leave/apply", icon: Clock3, title: "Request leave", desc: "Block dates before patients book them" },
    { href: "/doctor/patients", icon: FileText, title: "Patient records", desc: "Documents for patients you are seeing" },
    { href: "/doctor/chat", icon: MessageCircle, title: "Messages", desc: "Replies from your patients" },
    { href: "/doctor/earnings", icon: Wallet, title: "Earnings", desc: "Payouts and consultation history" },
    { href: "/doctor/assistant", icon: Compass, title: "AI Copilot", desc: "Look up your schedule in plain words" },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title={lastName ? `Good to see you, Dr. ${lastName}` : "Your clinic day"}
        description="Today's queue first, then the rest of your week."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/doctor/schedule">
                <CalendarDays aria-hidden="true" /> View Schedule
              </Link>
            </Button>
            <Button asChild>
              <Link href="/doctor/schedule">
                <PlusCircle aria-hidden="true" /> Create Slot
              </Link>
            </Button>
          </>
        }
      />

      <StatStrip
        loading={loading}
        items={[
          { label: "Appointments today", value: statsData?.todayAppointments ?? 0, href: "/doctor/today" },
          { label: "Active patients", value: statsData?.activePatients ?? 0, href: "/doctor/patients" },
          {
            label: "Waiting for you",
            value: statsData?.pendingConsults ?? 0,
            hint: (statsData?.pendingConsults ?? 0) > 0 ? "Confirm or decline these" : undefined,
            href: "/doctor/appointments",
          },
          { label: "Earned this month", value: formatRupees(statsData?.monthlyEarnings), href: "/doctor/earnings" },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-lg">Today&apos;s Appointments</CardTitle>
              <CardDescription className="mt-1">In the order you will see them.</CardDescription>
            </div>
            <Button asChild variant="link" size="sm">
              <Link href="/doctor/today">
                Open today <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {doctorId ? (
              <TodaysAppointmentSection doctorId={doctorId} />
            ) : (
              <p className="text-sm text-muted-foreground">We could not find your doctor profile. Sign out and sign in again.</p>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-lg">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="px-3">
            <ul className="space-y-0.5">
              {shortcuts.map(({ href, icon: Icon, title, desc }) => (
                <li key={href + title}>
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
