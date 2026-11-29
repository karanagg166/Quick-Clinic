"use client";

import { useEffect, useState } from "react";
import { useUserStore } from "@/store/userStore";
import { AdminStats } from "@/components/admin/profile/AdminStats";
import { RecentLogsWidget } from "@/components/admin/dashboard/RecentLogsWidget";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight } from "lucide-react";
import PageHeader from "@/components/general/PageHeader";
import LoadingSpinner from "@/components/general/LoadingSpinner";

interface AnalyticsData {
    users?: {
        total: number;
        doctors: number;
        patients: number;
        admins: number;
        activeDoctors: number;
    };
    appointments?: {
        total: number;
        completed: number;
        cancelled: number;
    };
    activity?: {
        recentLogins24h: number;
    };
}

export default function AdminDashboardPage() {
    const { user } = useUserStore();
    const [logs, setLogs] = useState([]);
    const [loadingLogs, setLoadingLogs] = useState(true);

    const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
    const [loadingAnalytics, setLoadingAnalytics] = useState(true);
    const [analyticsError, setAnalyticsError] = useState(false);

    useEffect(() => {
        const fetchLogs = async () => {
            setLoadingLogs(true);
            try {
                const params = new URLSearchParams();
                params.append("type", "audit");

                const res = await fetch(`/api/admin/logs?${params.toString()}`);
                const data = await res.json();
                if (data.logs) {
                    setLogs(data.logs);
                }
            } catch (error) {
                console.error("Failed to fetch dashboard logs", error);
            } finally {
                setLoadingLogs(false);
            }
        };

        const fetchAnalytics = async () => {
            setLoadingAnalytics(true);
            setAnalyticsError(false);
            try {
                const res = await fetch("/api/admin/analytics");
                if (res.ok) {
                    const data = await res.json();
                    setAnalytics(data);
                } else {
                    setAnalyticsError(true);
                }
            } catch (error) {
                console.error("Failed to fetch admin analytics", error);
                setAnalyticsError(true);
            } finally {
                setLoadingAnalytics(false);
            }
        };

        if (user) {
            fetchLogs();
            fetchAnalytics();
        }
    }, [user]);

    const recentLogins = analyticsError ? null : analytics?.activity?.recentLogins24h;

    return (
        <div className="space-y-8">
            <PageHeader
                title="Dashboard"
                description="Who is using the clinic today, and what they are doing."
                actions={
                    <Button asChild variant="outline">
                        <Link href="/admin/logs">View All Logs</Link>
                    </Button>
                }
            />

            <AdminStats
                recentLogins={recentLogins}
                totalUsers={analyticsError ? null : analytics?.users?.total}
                totalAppointments={analyticsError ? null : analytics?.appointments?.total}
                completedAppointments={analyticsError ? null : analytics?.appointments?.completed}
                loading={loadingAnalytics}
            />
            {analyticsError && (
                <p role="status" className="-mt-4 text-sm text-muted-foreground">
                    Analytics could not be loaded right now. The activity list below still works.
                </p>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-7">
                <Card className="lg:col-span-4">
                    <CardHeader>
                        <CardTitle className="text-lg">Recent Activity</CardTitle>
                        <CardDescription>The latest entries from the audit log.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {loadingLogs ? <LoadingSpinner label="Loading activity" className="py-10" /> : <RecentLogsWidget logs={logs} />}
                    </CardContent>
                </Card>

                <Card className="h-fit lg:col-span-3">
                    <CardHeader>
                        <CardTitle className="text-lg">Quick Actions</CardTitle>
                    </CardHeader>
                    <CardContent className="px-3">
                        <ul className="space-y-0.5">
                            {[
                                { href: "/admin/onboarding", title: "Review Onboarding Requests", desc: "Approve new admins before they get access" },
                                { href: "/admin/logs", title: "Search the logs", desc: "Filter by user, IP address or action" },
                            ].map((item) => (
                                <li key={item.href}>
                                    <Link href={item.href} className="group flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors duration-150 hover:bg-muted">
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-medium text-foreground">{item.title}</span>
                                            <span className="block text-xs text-muted-foreground">{item.desc}</span>
                                        </span>
                                        <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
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
