"use client";

import { useUserStore } from "@/store/userStore";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import LoadingSpinner from "@/components/general/LoadingSpinner";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminNavbar from "@/components/admin/AdminNavbar";
import Footer from "@/components/general/Footer";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const { user, hasHydrated } = useUserStore();
    const router = useRouter();
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);

    useEffect(() => {
        if (!hasHydrated) return;
        if (!user) {
            router.replace("/auth/login");
        } else if (user.role !== "ADMIN") {
            router.replace("/unauthorized");
        }
    }, [user, hasHydrated, router]);

    const isAuthorized = Boolean(hasHydrated && user && user.role === "ADMIN");

    if (!hasHydrated || !isAuthorized) {
        return (
            <div className="h-screen w-full flex items-center justify-center bg-background">
                <LoadingSpinner label="Checking your access" />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background">
            <AdminSidebar isSidebarOpen={isSidebarOpen} setSidebarOpen={setIsSidebarOpen} />
            <AdminNavbar isSidebarOpen={isSidebarOpen} setSidebarOpen={setIsSidebarOpen} />

            <main id="main" className="min-h-screen bg-background pt-16">
                <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</div>
            </main>
            <Footer />
        </div>
    );
}
