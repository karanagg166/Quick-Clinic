'use client';

import {
  LayoutDashboard,
  CalendarDays,
  CalendarCheck2,
  Users,
  FileClock,
  ClipboardList,
  Wallet,
  UserCircle,
  MessageCircle,
  Compass,
} from 'lucide-react';
import AppSidebar, { type SidebarItem } from '@/components/general/AppSidebar';

interface DoctorSidebarProps {
  isSidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const menuItems: SidebarItem[] = [
  { label: 'Dashboard', href: '/doctor', icon: LayoutDashboard },
  { label: "Today's Schedule", href: '/doctor/today', icon: CalendarCheck2 },
  { label: 'My Schedule', href: '/doctor/schedule', icon: CalendarDays },
  { label: 'All Appointments', href: '/doctor/appointments', icon: FileClock },
  {
    label: 'Patients',
    href: '/doctor/findPatients',
    icon: Users,
    submenu: [
      { label: 'My Patients', href: '/doctor/patients' },
      { label: 'Patient Reports', href: '/doctor/patients/reports' },
      { label: 'History Logs', href: '/doctor/patients/history' },
    ],
  },
  { label: 'Chat', href: '/doctor/chat', icon: MessageCircle },
  { label: 'AI Copilot', href: '/doctor/assistant', icon: Compass },
  {
    label: 'Leave Management',
    href: '/doctor/leave',
    icon: ClipboardList,
    submenu: [
      { label: 'Leave Overview', href: '/doctor/leave' },
      { label: 'Apply Leave', href: '/doctor/leave/apply' },
      { label: 'Leave History', href: '/doctor/leave/history' },
    ],
  },
  { label: 'Earnings', href: '/doctor/earnings', icon: Wallet },
  { label: 'Doctor Profile', href: '/doctor/profile', icon: UserCircle },
];

export default function DoctorSidebar({ isSidebarOpen, setSidebarOpen }: DoctorSidebarProps) {
  return (
    <AppSidebar
      title="Doctor Portal"
      subtitle="Your day, your patients, your hours"
      items={menuItems}
      rootHref="/doctor"
      isSidebarOpen={isSidebarOpen}
      setSidebarOpen={setSidebarOpen}
    />
  );
}
