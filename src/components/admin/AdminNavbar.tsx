'use client';

import AppTopBar from '@/components/general/AppTopBar';

interface AdminNavbarProps {
    isSidebarOpen: boolean;
    setSidebarOpen: (open: boolean) => void;
}

const links = [
    { href: '/admin', label: 'Dashboard' },
    { href: '/admin/logs', label: 'Logs' },
    { href: '/admin/onboarding', label: 'Onboarding' },
];

export default function AdminNavbar({ isSidebarOpen, setSidebarOpen }: AdminNavbarProps) {
    return (
        <AppTopBar
            homeHref="/admin"
            areaLabel="Admin"
            links={links}
            profileHref="/admin/profile"
            fallbackName="Admin"
            isSidebarOpen={isSidebarOpen}
            setSidebarOpen={setSidebarOpen}
        />
    );
}
