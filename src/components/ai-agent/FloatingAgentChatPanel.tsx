"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useAgentChat } from "@/hooks/useAgentChat";
import { validateAgentMessage } from "@/lib/ai-agent/client";
import { getStarterPromptsForRole } from "@/lib/ai-agent/starters";
import { AgentRole, MAX_AGENT_MESSAGE_LENGTH } from "@/lib/ai-agent/types";
import { cn } from "@/lib/utils";
import { AgentMessage } from "./AgentMessage";
import { AiPetIcon } from "./AiPetIcon";

interface FloatingAgentChatPanelProps {
  role: AgentRole;
  userId?: string | null;
  userName?: string | null;
  onClose: () => void;
}

export function FloatingAgentChatPanel({
  role,
  userId,
  userName,
  onClose,
}: FloatingAgentChatPanelProps) {
  const [input, setInput] = useState("");
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);

  const {
    messages,
    pendingApprovals,
    mode,
    isSending,
    processingApprovalId,
    error,
    createThread,
    sendMessage,
    decideApproval,
    retryMessage,
    clearError,
  } = useAgentChat({ role, userId });

  const starterPrompts = useMemo(
    () => getStarterPromptsForRole(role).slice(0, 3),
    [role]
  );
  const inputValidation = useMemo(
    () => (input.trim() ? validateAgentMessage(input) : null),
    [input]
  );

  useEffect(() => {
    scrollBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, isSending]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  const assistantHref = role === "DOCTOR" ? "/doctor/assistant" : "/patient/assistant";
  const petTitle = role === "DOCTOR" ? "AI Copilot" : "Care assistant";
  const canSend =
    !isSending &&
    Boolean(input.trim()) &&
    (inputValidation ? inputValidation.valid : true);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    if (await sendMessage(input)) setInput("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 w-[calc(100vw-2rem)] sm:w-[410px] h-[560px] max-h-[calc(100vh-6.5rem)]">
      <Card
        data-testid="floating-ai-chat-panel"
        role="dialog"
        aria-label={petTitle}
        className="flex flex-col h-full w-full overflow-hidden py-0 gap-0 border shadow-xl bg-card origin-bottom-right animate-in fade-in zoom-in-95 slide-in-from-bottom-2 duration-200"
      >
        <div className="flex items-center justify-between gap-2 border-b bg-card px-4 py-3 text-foreground">
          <div className="flex items-center gap-2.5 min-w-0">
            <AiPetIcon size="sm" mood={isSending ? "thinking" : "idle"} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-sans text-sm font-semibold tracking-normal">{petTitle}</h2>
                <Badge variant={mode === "live" ? "success" : "outline"} className="px-1.5 py-0 text-[11px]">
                  {mode === "live" ? "Live" : "Preview"}
                </Badge>
              </div>
              <p className="truncate text-xs text-muted-foreground">
                {role === "DOCTOR"
                  ? "Your schedule, patient context and approvals"
                  : "Doctors, open slots and your records"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => createThread()}
              aria-label="New chat"
              title="New chat"
              className="text-muted-foreground hover:text-foreground"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </Button>

            <Button asChild type="button" variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground">
              <Link href={assistantHref} aria-label="Expand full workspace" title="Expand full workspace" onClick={onClose}>
                <Maximize2 className="w-4 h-4" />
              </Link>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label="Close AI chat"
              title="Close AI chat"
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {pendingApprovals.length > 0 && (
          <div className="flex items-center gap-2 border-b border-warning-line bg-warning-soft px-4 py-2 text-xs text-warning">
            <ShieldAlert className="w-4 h-4 text-warning shrink-0" />
            <span className="font-medium truncate">
              {pendingApprovals.length === 1
                ? "1 action is waiting for your approval below"
                : `${pendingApprovals.length} actions are waiting for your approval`}
            </span>
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto bg-background p-4" aria-live="polite">
          {messages.length === 0 ? (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5 px-1">
                <h3 className="text-base font-semibold text-foreground">
                  {userName ? `Hi ${userName.split(" ")[0]}, what do you need?` : "What do you need?"}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                    {role === "DOCTOR"
                    ? "I can look up your open slots and patient documents, and prepare schedule changes for you to approve."
                    : "I can find doctors, check open slots and prepare a booking for you to confirm. I never book without your OK."}
                </p>
              </div>

              <div className="space-y-2">
                {starterPrompts.map((starter) => (
                  <button
                    key={starter.id}
                    type="button"
                    disabled={isSending}
                    onClick={() => void sendMessage(starter.prompt)}
                    className="w-full rounded-lg border bg-card px-3 py-2.5 text-left transition-colors duration-150 hover:bg-muted disabled:opacity-50"
                  >
                    <p className="text-sm font-medium text-foreground">{starter.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{starter.description}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => (
              <AgentMessage
                key={message.id}
                message={message}
                processingApprovalId={processingApprovalId}
                onDecideApproval={decideApproval}
                onRetry={retryMessage}
              />
            ))
          )}

          {isSending && (
            <div className="flex items-center gap-2.5">
              <AiPetIcon size="sm" mood="thinking" />
              <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
                Looking that up...
              </div>
            </div>
          )}

          <div ref={scrollBottomRef} />
        </div>

        {error && (
          <div className="mx-3 mb-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{error}</span>
            </span>
            <button type="button" onClick={clearError} aria-label="Dismiss error" className="-m-1 shrink-0 rounded p-1 hover:opacity-75">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="border-t bg-card p-3 space-y-1.5">
          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                role === "DOCTOR"
                  ? "Ask about your slots or a patient..."
                  : "Ask about doctors or open slots..."
              }
              aria-label="Message AI assistant"
              rows={2}
              disabled={isSending}
              className="min-h-[46px] max-h-28 resize-none text-sm"
            />
            <Button type="submit" size="icon" disabled={!canSend} aria-label="Send message">
              {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="truncate">
              {inputValidation && !inputValidation.valid ? (
                <span className="text-destructive font-medium">{inputValidation.error}</span>
              ) : (
                "Enter to send, Shift+Enter for a new line"
              )}
            </span>
            <span className={cn("shrink-0 tabular-nums", input.length > MAX_AGENT_MESSAGE_LENGTH ? "text-destructive font-semibold" : "")}>
              {input.length}/{MAX_AGENT_MESSAGE_LENGTH}
            </span>
          </div>
        </form>
      </Card>
    </div>
  );
}
