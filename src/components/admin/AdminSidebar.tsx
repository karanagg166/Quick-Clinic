'use client';

import { LayoutDashboard, FileText, UserCircle, ShieldAlert } from 'lucide-react';
import AppSidebar, { type SidebarItem } from '@/components/general/AppSidebar';

interface AdminSidebarProps {
    isSidebarOpen: boolean;
    setSidebarOpen: (open: boolean) => void;
}

const menuItems: SidebarItem[] = [
    { label: 'Dashboard', href: '/admin', icon: LayoutDashboard },
    { label: 'Monitor Logs', href: '/admin/logs', icon: FileText },
    { label: 'Onboarding', href: '/admin/onboarding', icon: ShieldAlert },
    { label: 'Admin Profile', href: '/admin/profile', icon: UserCircle },
];

export default function AdminSidebar({ isSidebarOpen, setSidebarOpen }: AdminSidebarProps) {
    return (
        <AppSidebar
            title="Admin Console"
            subtitle="Clinic operations"
            items={menuItems}
            rootHref="/admin"
            isSidebarOpen={isSidebarOpen}
            setSidebarOpen={setSidebarOpen}
        />
    );
}
