"use client";

import { Badge } from "@/components/ui/badge";
import { ActionRiskLevel, AgentRole, AgentStarterPrompt } from "@/lib/ai-agent/types";
import { cn } from "@/lib/utils";
import { AiPetIcon } from "./AiPetIcon";

const STARTER_RISK_BADGE: Record<
  ActionRiskLevel,
  { label: string; className: string }
> = {
  LOW_AUTONOMOUS: {
    label: "Read-only",
    className: "bg-success-soft text-success border-success-line",
  },
  MEDIUM_HUMAN_APPROVAL: {
    label: "Approval",
    className: "bg-warning-soft text-warning border-warning-line",
  },
  HIGH_CLINICAL_RESTRICTED: {
    label: "Restricted",
    className: "bg-danger-soft text-danger border-danger-line",
  },
};

interface AgentEmptyStateProps {
  role: AgentRole;
  portalTitle: string;
  userName?: string;
  starterPrompts: AgentStarterPrompt[];
  isSending: boolean;
  onSelectStarter: (prompt: string) => void;
}

export function AgentEmptyState({
  role,
  portalTitle,
  userName,
  starterPrompts,
  isSending,
  onSelectStarter,
}: AgentEmptyStateProps) {
  return (
    <div className="max-w-2xl mx-auto py-4 sm:py-8 space-y-6">
      <div className="space-y-2">
        <AiPetIcon size="lg" mood="idle" />
        <h2 className="pt-2 text-2xl text-foreground">
          {userName ? `Hello, ${userName.split(" ")[0]}` : portalTitle}
        </h2>
        <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">
          {role === "DOCTOR"
            ? "Ask about your open slots, upcoming appointments or the records of patients you are seeing. Anything that changes your schedule waits for your sign-off."
            : "Ask about your uploaded documents, find a doctor with open slots, or manage a booking. Nothing is booked or changed until you approve it."}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {starterPrompts.map((starter) => {
          const risk = STARTER_RISK_BADGE[starter.riskLevel];
          return (
            <button
              key={starter.id}
              type="button"
              disabled={isSending}
              onClick={() => onSelectStarter(starter.prompt)}
              className="space-y-1.5 rounded-lg border bg-card p-3.5 text-left transition-colors duration-150 hover:bg-muted disabled:opacity-50"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">
                  {starter.title}
                </span>
                <Badge
                  variant="outline"
                  className={cn("px-1.5 py-0 text-[11px]", risk.className)}
                >
                  {risk.label}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {starter.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
