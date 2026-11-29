'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useUserStore } from '@/store/userStore';
import DoctorNavbar from '@/components/doctor/navbar';
import DoctorSidebar from '@/components/doctor/sidebar';
import Footer from '@/components/general/Footer';
import LoadingSpinner from '@/components/general/LoadingSpinner';
import { FloatingAgentWidget } from '@/components/ai-agent/FloatingAgentWidget';

export default function DoctorDashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const router = useRouter();
  const pathname = usePathname();
  const doctorId = useUserStore((s) => s.doctorId);
  const hasHydrated = useUserStore((s) => s.hasHydrated);
  const [isSidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [checkingSchedule, setCheckingSchedule] = useState<boolean>(true);

  useEffect(() => {
    if (!hasHydrated) return;
    if (!doctorId) {
      setCheckingSchedule(false);
      return;
    }

    if (pathname === '/doctor/schedule/weeklySchedule') {
      setCheckingSchedule(false);
      return;
    }

    const checkSchedule = async () => {
      try {
        const res = await fetch(`/api/doctors/${doctorId}/schedule`);
        if (res.status === 404) {
          router.replace('/doctor/schedule/weeklySchedule');
        } else {
          setCheckingSchedule(false);
        }
      } catch (err) {
        console.error("Error checking schedule:", err);
        setCheckingSchedule(false);
      }
    };

    checkSchedule();
  }, [doctorId, hasHydrated, pathname, router]);

  if (hasHydrated && doctorId && pathname !== '/doctor/schedule/weeklySchedule' && checkingSchedule) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <LoadingSpinner label="Checking your weekly schedule" />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <DoctorSidebar isSidebarOpen={isSidebarOpen} setSidebarOpen={setSidebarOpen} />
      <DoctorNavbar isSidebarOpen={isSidebarOpen} setSidebarOpen={setSidebarOpen} />
      <main id="main" className="min-h-screen bg-background pt-16">
        <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</div>
      </main>
      <Footer />
      <FloatingAgentWidget role="DOCTOR" />
    </div>
  );
}
