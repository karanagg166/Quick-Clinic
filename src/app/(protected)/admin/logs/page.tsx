"use client";

import { useEffect, useState } from "react";
import PageHeader from "@/components/general/PageHeader";
import LoadingSpinner from "@/components/general/LoadingSpinner";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { showToast } from "@/lib/toast";
import { LogFilters } from "@/components/admin/dashboard/LogFilters";
import { useUserStore } from "@/store/userStore";


type Log = {
    id: string;
    userId: string | null;
    user?: {
        name: string;
        email: string;
        role: string;
    };
    action: string;
    tag?: string | null;
    metadata?: any;
    targetId?: string;
    createdAt: string;
};

export default function LogsPage() {
    const { user } = useUserStore(); // Get current user for scope
    const [logs, setLogs] = useState<Log[]>([]);
    const [loading, setLoading] = useState(true);
    const [filters, setFilters] = useState<{
        type: string;
        scope: string;
        tag?: string;
        action?: string;
    }>({ type: "audit", scope: "all", tag: "", action: "" });

    const fetchLogs = async () => {
        try {
            setLoading(true);
            const params = new URLSearchParams();
            params.append("type", filters.type);

            if (filters.scope === "my" && user?.id) {
                params.append("userId", user.id);
                params.append("scope", "my");
            }

            if (filters.tag) {
                params.append("tag", filters.tag);
            }

            if (filters.action) {
                params.append("action", filters.action);
            }

            const res = await fetch(`/api/admin/logs?${params.toString()}`);
            const data = await res.json();

            if (data.logs) {
                setLogs(data.logs);
            } else {
                setLogs([]);
            }
        } catch (error) {
            console.error("Failed to fetch logs", error);
            showToast.error("Failed to fetch logs");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchLogs();
    }, [filters, user]);

    const handleFilterChange = (newFilters: any) => {
        setFilters(prev => ({ ...prev, ...newFilters }));
    };

    const getActionBadgeVariant = (action: string) => {
        if (action.includes("DENIED")) return "destructive";
        if (action.includes("VIEW") || action.includes("DOWNLOAD") || action.includes("LIST")) return "secondary";
        return "default";
    };

    return (
        <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
            <PageHeader
                title="System & Audit Logs"
                description="Every sign-in, booking change and medical-record access, with who did it and when."
            />

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Log Entries</CardTitle>
                    <div className="mt-2">
                        <LogFilters onFilterChange={handleFilterChange} loading={loading} />
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="overflow-x-auto rounded-lg border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Timestamp</TableHead>
                                    <TableHead>User / Actor</TableHead>
                                    <TableHead>Category / Tag</TableHead>
                                    <TableHead>Action</TableHead>
                                    <TableHead>Details / Target</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow>
                                        <TableCell colSpan={5} className="h-28 text-center text-sm text-muted-foreground">
                                            <LoadingSpinner label="Loading logs" />
                                        </TableCell>
                                    </TableRow>
                                ) : logs.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={5} className="h-28 text-center text-sm text-muted-foreground">
                                            No entries match these filters. Widen the date range or clear a filter.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    logs.map((log) => (
                                        <TableRow key={log.id}>
                                            <TableCell className="whitespace-nowrap text-xs tabular-nums">
                                                {format(new Date(log.createdAt), "PP p")}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-col">
                                                    <span className="font-medium text-xs">
                                                        {log.user?.name || "System"}
                                                    </span>
                                                    <span className="text-xs text-muted-foreground">
                                                        {log.user?.email || "No email"}
                                                    </span>
                                                    <Badge variant="secondary" className="mt-1 w-fit text-[11px]">
                                                        {log.user?.role || "SYSTEM"}
                                                    </Badge>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <Badge
                                                    variant="outline"
                                                    className={`text-[11px] ${log.tag === "MEDICAL_RECORD" ? "border-primary/40 text-primary" : ""}`}
                                                >
                                                    {log.tag || "SYSTEM"}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>
                                                <Badge
                                                    variant={getActionBadgeVariant(log.action)}
                                                    className="text-xs"
                                                >
                                                    {log.action}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="max-w-md text-xs">
                                                {filters.type === "access" ? (
                                                    <span className="text-muted-foreground">
                                                        Target ID: <span className="font-mono text-foreground">{log.targetId || "N/A"}</span>
                                                    </span>
                                                ) : (
                                                    <code className="break-all rounded bg-muted px-1.5 py-0.5 text-xs">
                                                        {typeof log.metadata === "string"
                                                            ? log.metadata
                                                            : JSON.stringify(log.metadata || {})}
                                                    </code>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
