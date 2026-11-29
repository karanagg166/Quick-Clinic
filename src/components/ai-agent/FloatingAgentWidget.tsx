"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import { AgentRole } from "@/lib/ai-agent/types";
import { cn } from "@/lib/utils";
import { useUserStore } from "@/store/userStore";
import { AiPetIcon } from "./AiPetIcon";
import { FloatingAgentChatPanel } from "./FloatingAgentChatPanel";

interface FloatingAgentWidgetProps {
  role: AgentRole;
}

export function FloatingAgentWidget({ role }: FloatingAgentWidgetProps) {
  const pathname = usePathname();
  const user = useUserStore((state) => state.user);
  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const isOnAssistantPage =
    pathname?.startsWith("/patient/assistant") ||
    pathname?.startsWith("/doctor/assistant");

  if (isOnAssistantPage) return null;

  const petBadgeLabel = role === "DOCTOR" ? "AI Copilot" : "Care assistant";

  if (!isOpen) {
    return (
      <div className="fixed bottom-5 right-5 z-50">
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          aria-label="Ask AI Assistant"
          data-testid="floating-ai-pet-trigger"
          className={cn(
            "flex h-12 items-center gap-2 rounded-full pl-2 pr-4",
            "bg-primary text-primary-foreground shadow-lg",
            "transition-[transform,background-color] duration-150 ease-out hover:bg-primary/90 active:scale-[0.97]"
          )}
        >
          <AiPetIcon size="md" mood={isHovered ? "excited" : "idle"} inverted />
          <span className="flex flex-col items-start text-left leading-tight">
            <span className="text-sm font-semibold">Ask AI</span>
            <span className="text-[11px] opacity-85">{petBadgeLabel}</span>
          </span>
        </button>
      </div>
    );
  }

  return (
    <FloatingAgentChatPanel
      role={role}
      userId={user?.id}
      userName={user?.name}
      onClose={() => setIsOpen(false)}
    />
  );
}
