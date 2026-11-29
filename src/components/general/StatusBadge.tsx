"use client";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CheckCircle2, Clock, XCircle, AlertCircle, Calendar, RotateCcw } from "lucide-react";

type StatusType = "confirmed" | "pending" | "cancelled" | "completed" | "upcoming";

interface StatusBadgeProps {
  status: StatusType | string;
  className?: string;
  showIcon?: boolean;
}

type Tone = "success" | "warning" | "destructive" | "info" | "secondary" | "outline";

// One meaning, one colour: green is done or confirmed, ochre needs attention,
// brick red has ended badly, slate blue is informational, grey is inert.
const statusConfig: Record<string, { label: string; tone: Tone; icon?: React.ComponentType<{ className?: string }> }> = {
  confirmed: { label: "Confirmed", tone: "success", icon: CheckCircle2 },
  pending: { label: "Pending", tone: "warning", icon: Clock },
  cancelled: { label: "Cancelled", tone: "destructive", icon: XCircle },
  completed: { label: "Completed", tone: "info", icon: CheckCircle2 },
  upcoming: { label: "Upcoming", tone: "outline", icon: Calendar },
  expired: { label: "Expired", tone: "secondary", icon: XCircle },
  no_show: { label: "No-show", tone: "warning", icon: AlertCircle },
  rescheduled: { label: "Rescheduled", tone: "info", icon: RotateCcw },
};

export default function StatusBadge({ status, className, showIcon = true }: StatusBadgeProps) {
  const normalizedStatus = status.toLowerCase();
  const config = statusConfig[normalizedStatus] || {
    label: status.charAt(0).toUpperCase() + status.slice(1).toLowerCase().replace(/_/g, " "),
    tone: "outline" as const,
  };

  const Icon = config.icon;

  return (
    <Badge variant={config.tone} className={cn("gap-1.5 font-medium", className)}>
      {showIcon && Icon && <Icon className="w-3 h-3" aria-hidden="true" />}
      {config.label}
    </Badge>
  );
}
