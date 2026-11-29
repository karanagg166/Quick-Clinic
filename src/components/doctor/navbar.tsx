'use client';
// Made by Karan Aggarwal & Harsh Mishra

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Wallet } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import { formatRupees } from '@/lib/utils';
import AppTopBar from '@/components/general/AppTopBar';

const links = [
  { href: '/doctor', label: 'Dashboard' },
  { href: '/doctor/today', label: 'Today' },
  { href: '/doctor/schedule', label: 'Schedule' },
  { href: '/doctor/appointments', label: 'Appointments' },
  { href: '/doctor/findPatients', label: 'Patients', from: 'xl' as const },
  { href: '/doctor/chat', label: 'Chat', from: 'xl' as const },
];

interface DoctorNavbarProps {
  isSidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

export default function DoctorNavbar({ isSidebarOpen, setSidebarOpen }: DoctorNavbarProps) {
  const doctorId = useUserStore((state) => state.doctorId);
  const [balance, setBalance] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(true);

  // Fetch doctor balance
  useEffect(() => {
    const fetchBalance = async () => {
      if (!doctorId) {
        setLoadingBalance(false);
        return;
      }

      try {
        const response = await fetch(`/api/doctors/${doctorId}/balance`, {
          credentials: 'include',
        });
        if (response.ok) {
          const data = await response.json();
          setBalance(data.balanceInRupees);
        }
      } catch (error) {
        console.error('Failed to fetch balance:', error);
      } finally {
        setLoadingBalance(false);
      }
    };

    fetchBalance();
    // Refresh balance every 30 seconds
    const interval = setInterval(fetchBalance, 30000);
    return () => clearInterval(interval);
  }, [doctorId]);

  const balanceChip = doctorId ? (
    <Link
      href="/doctor/earnings"
      className="mr-1 hidden h-9 items-center gap-1.5 rounded-md border px-2.5 text-sm transition-colors duration-150 hover:bg-muted sm:inline-flex"
      aria-label={loadingBalance ? 'Balance loading' : `Available balance ${formatRupees(balance)}. Open earnings`}
    >
      <Wallet className="size-4 text-muted-foreground" aria-hidden="true" />
      <span className="font-medium tabular-nums text-foreground">{loadingBalance ? '...' : formatRupees(balance)}</span>
    </Link>
  ) : null;

  return (
    <AppTopBar
      homeHref="/doctor"
      areaLabel="Doctor"
      links={links}
      profileHref="/doctor/profile"
      fallbackName="Doctor"
      isSidebarOpen={isSidebarOpen}
      setSidebarOpen={setSidebarOpen}
      extra={balanceChip}
    />
  );
}
