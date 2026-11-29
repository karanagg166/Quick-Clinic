"use client";

import { format } from "date-fns";
import { Activity } from "lucide-react";

function actionLabel(action: string) {
    return String(action || "")
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/^\w/, (c) => c.toUpperCase());
}

/** A scrolling list of the latest audit-log entries. Renders inside whatever card holds it. */
export function RecentLogsWidget({ logs }: { logs: any[] }) {
    if (logs.length === 0) {
        return (
            <div className="flex flex-col items-center py-10 text-center">
                <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-muted">
                    <Activity className="size-6 text-muted-foreground" aria-hidden="true" />
                </span>
                <p className="font-medium text-foreground">No recent activity.</p>
                <p className="mt-1 text-sm text-muted-foreground">Sign-ins, bookings and record access will be listed here as they happen.</p>
            </div>
        );
    }

    return (
        <div tabIndex={0} role="region" aria-label="Recent activity" className="max-h-[320px] w-full overflow-y-auto rounded-md pr-3">
            <ul className="divide-y">
                {logs.map((log) => (
                    <li key={log.id} className="flex items-center justify-between gap-4 py-3 first:pt-0">
                        <div className="min-w-0 space-y-0.5">
                            <p className="truncate text-sm font-medium text-foreground">{actionLabel(log.action)}</p>
                            <p className="truncate text-xs text-muted-foreground">
                                {log.user?.email || "System"} · <time dateTime={log.createdAt}>{format(new Date(log.createdAt), "PP p")}</time>
                            </p>
                        </div>
                        <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                            {log.metadata ? "Audit" : "Access"}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
