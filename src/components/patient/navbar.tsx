'use client';
// Made by Karan Aggarwal & Harsh Mishra

import AppTopBar from '@/components/general/AppTopBar';

interface PatientNavbarProps {
    isSidebarOpen: boolean;
    setSidebarOpen: (open: boolean) => void;
}

const links = [
    { href: '/patient', label: 'Dashboard' },
    { href: '/patient/appointments', label: 'Appointments' },
    { href: '/patient/findDoctors', label: 'Find Doctors' },
    { href: '/patient/medical-documents', label: 'Documents', from: 'xl' as const },
    { href: '/patient/chat', label: 'Chat' },
    { href: '/patient/assistant', label: 'Assistant', from: 'xl' as const },
];

export default function PatientNavbar({ isSidebarOpen, setSidebarOpen }: PatientNavbarProps) {
    return (
        <AppTopBar
            homeHref="/patient"
            areaLabel="Patient"
            links={links}
            profileHref="/patient/profile"
            fallbackName="Patient"
            isSidebarOpen={isSidebarOpen}
            setSidebarOpen={setSidebarOpen}
        />
    );
}
