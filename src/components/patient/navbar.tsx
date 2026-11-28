'use client';
// Made by Karan Aggarwal & Harsh Mishra

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, Menu } from 'lucide-react';
import { useUserStore } from '@/store/userStore';
import Avatar from '@/components/general/Avatar';
import Logo from '@/components/general/Logo';
import NotificationMenu from '@/components/general/NotificationMenu';
import { AiPetIcon } from '@/components/ai-agent/AiPetIcon';

interface PatientNavbarProps {
    isSidebarOpen: boolean;
    setSidebarOpen: (open: boolean) => void;
}

export default function PatientNavbar({ isSidebarOpen, setSidebarOpen }: PatientNavbarProps) {
    const router = useRouter();
    const logout = useUserStore((state) => state.logout);
    const user = useUserStore((state) => state.user);

    const handleLogout = async () => {
        try {
            await fetch('/api/user/logout', { method: 'POST', credentials: 'include' });
        } catch (err) {
            console.error('Logout failed', err);
        }
        logout();
        router.push('/auth/login');
    };

    return (
        <nav className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-3 sm:px-6 py-2.5 sm:py-3.5 bg-background/95 backdrop-blur-sm border-b border-border shadow-xs text-foreground">
            {/* Left Section - Menu Toggle & Logo & Brand */}
            <div className="flex items-center gap-2 sm:gap-6">
                {/* Menu Toggle Button */}
                <button
                    type="button"
                    onClick={() => setSidebarOpen(!isSidebarOpen)}
                    className="p-1.5 sm:p-2 hover:bg-accent rounded-lg transition-colors"
                    aria-label="Toggle sidebar"
                >
                    <Menu className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
                </button>
                <div className="flex items-center gap-2">
                    <Logo />
                </div>

                {/* Navigation Links - Desktop */}
                <div className="hidden lg:flex items-center gap-4 xl:gap-6">
                    <Link
                        href="/patient"
                        className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors"
                    >
                        Dashboard
                    </Link>
                    <Link
                        href="/patient/appointments"
                        className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors"
                    >
                        Appointments
                    </Link>
                    <Link
                        href="/patient/findDoctors"
                        className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors"
                    >
                        Find Doctors
                    </Link>
                    <Link
                        href="/patient/chat"
                        className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors"
                    >
                        Chat
                    </Link>
                    <Link
                        href="/patient/assistant"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-sm font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 transition-colors"
                    >
                        <AiPetIcon size="xs" />
                        <span>AI Assistant</span>
                    </Link>
                </div>
            </div>

            {/* Right Section - Actions */}
            <div className="flex items-center gap-2 sm:gap-3">
                {/* Compact mobile Ask AI link */}
                <Link
                    href="/patient/assistant"
                    aria-label="Ask AI Assistant"
                    className="lg:hidden inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 transition-colors"
                >
                    <AiPetIcon size="xs" />
                    <span className="hidden sm:inline">Ask AI</span>
                </Link>

                {/* Notifications */}
                <NotificationMenu />
                
                {/* Profile Section */}
                <div className="flex items-center gap-2 pl-1 sm:pl-2 border-l border-border">
                    <Link href="/patient/profile" className="flex items-center gap-2 hover:bg-accent p-1 sm:px-2 sm:py-1 rounded-lg transition-colors">
                        <Avatar
                            src={user?.profileImageUrl}
                            name={user?.name || "User"}
                            size="sm"
                        />
                        <span className="text-sm font-medium text-foreground hidden xl:block max-w-[120px] truncate">
                            {user?.name || "Patient"}
                        </span>
                    </Link>
                </div>

                {/* Logout */}
                <button
                    type="button"
                    onClick={handleLogout}
                    className="p-1.5 sm:p-2 hover:bg-destructive/10 hover:text-destructive rounded-lg transition-colors"
                    title="Logout"
                    aria-label="Logout"
                >
                    <LogOut className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                </button>
            </div>
        </nav>
    );
}
