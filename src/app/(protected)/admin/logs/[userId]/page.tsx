"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/general/PageHeader";
import LoadingSpinner from "@/components/general/LoadingSpinner";
import { useParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RecentLogsWidget } from "@/components/admin/dashboard/RecentLogsWidget";

export default function UserLogsPage() {
    const params = useParams();
    const userId = params.userId as string;
    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchLogs = async () => {
            try {
                const searchParams = new URLSearchParams();
                searchParams.append("userId", userId);
                const res = await fetch(`/api/admin/logs?${searchParams.toString()}`);
                const data = await res.json();
                if (data.logs) setLogs(data.logs);
            } catch (error) {
                console.error("Failed to fetch user logs", error);
            } finally {
                setLoading(false);
            }
        }
        if (userId) fetchLogs();
    }, [userId]);

    return (
        <div className="space-y-6">
            <PageHeader
                back={
                    <Button asChild variant="ghost" size="sm" className="-ml-3">
                        <Link href="/admin/logs">
                            <ArrowLeft aria-hidden="true" /> All logs
                        </Link>
                    </Button>
                }
                title="User Activity History"
                description={<>Everything recorded for user <span className="font-mono text-xs">{userId}</span>, newest first.</>}
            />

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Activity Log <span className="font-normal tabular-nums text-muted-foreground">({logs.length})</span></CardTitle>
                </CardHeader>
                <CardContent>
                    {loading ? (
                        <LoadingSpinner label="Loading activity" className="py-10" />
                    ) : (
                        <RecentLogsWidget logs={logs} />
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
