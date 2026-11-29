'use client';

import { LayoutDashboard, Calendar, Stethoscope, MessageCircle, FolderHeart, Compass, UserCircle } from 'lucide-react';
import AppSidebar, { type SidebarItem } from '@/components/general/AppSidebar';

interface PatientSidebarProps {
  isSidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const menuItems: SidebarItem[] = [
  { label: 'Dashboard', href: '/patient', icon: LayoutDashboard },
  { label: 'My Appointments', href: '/patient/appointments', icon: Calendar },
  { label: 'Medical Documents', href: '/patient/medical-documents', icon: FolderHeart },
  { label: 'Find Doctors', href: '/patient/findDoctors', icon: Stethoscope },
  { label: 'Chat', href: '/patient/chat', icon: MessageCircle },
  { label: 'AI Assistant', href: '/patient/assistant', icon: Compass },
  { label: 'Profile', href: '/patient/profile', icon: UserCircle },
];

export default function PatientSidebar({ isSidebarOpen, setSidebarOpen }: PatientSidebarProps) {
  return (
    <AppSidebar
      title="Patient Portal"
      subtitle="Your visits, records and messages"
      items={menuItems}
      rootHref="/patient"
      isSidebarOpen={isSidebarOpen}
      setSidebarOpen={setSidebarOpen}
    />
  );
}
