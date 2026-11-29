import StatStrip from "@/components/general/StatStrip";

interface AdminStatsProps {
    totalUsers?: number | null;
    totalAppointments?: number | null;
    recentLogins?: number | null;
    completedAppointments?: number | null;
    loading?: boolean;
}

const show = (value?: number | null) => (value === null || value === undefined ? "Unavailable" : value.toLocaleString("en-IN"));

/** Platform totals for the admin dashboard. Shows "Unavailable" rather than a made-up number when analytics fail. */
export function AdminStats({ totalUsers, totalAppointments, recentLogins, completedAppointments, loading = false }: AdminStatsProps) {
    return (
        <StatStrip
            loading={loading}
            items={[
                { label: "Sign-ins, last 24 hours", value: show(recentLogins) },
                { label: "Total users", value: show(totalUsers) },
                { label: "Appointments booked", value: show(totalAppointments), href: "/admin/logs" },
                { label: "Appointments completed", value: show(completedAppointments) },
            ]}
        />
    );
}
