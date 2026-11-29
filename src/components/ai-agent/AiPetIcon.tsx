"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface AiPetIconProps {
  className?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  mood?: "idle" | "thinking" | "excited";
  /** Kept for API compatibility; the mark no longer draws a glow. */
  showGlow?: boolean;
  /** Draw for a solid primary background (light mark on dark fill). */
  inverted?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AiPetIconProps["size"]>, string> = {
  xs: "w-5 h-5",
  sm: "w-7 h-7",
  md: "w-8 h-8",
  lg: "w-11 h-11",
  xl: "w-14 h-14",
};

/**
 * The assistant's mark: a speech bubble holding the clinic cross. While the
 * assistant is working the cross gives way to three dots.
 */
export function AiPetIcon({ className, size = "md", mood = "idle", inverted = false }: AiPetIconProps) {
  const bubble = inverted ? "fill-primary-foreground" : "fill-primary";
  const mark = inverted ? "fill-primary" : "fill-primary-foreground";

  return (
    <span
      data-testid="ai-pet-icon"
      data-mood={mood}
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center transition-transform duration-200",
        SIZE_CLASSES[size],
        mood === "excited" && "scale-105",
        className
      )}
    >
      <svg viewBox="0 0 32 32" className="size-full">
        <path
          className={bubble}
          d="M8 4h16a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5h-7.2l-5.3 4.4c-.7.6-1.7.1-1.7-.8V24H8a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5z"
        />
        {mood === "thinking" ? (
          <g className={mark}>
            <circle cx="10.5" cy="14" r="1.8" className="animate-pulse" />
            <circle cx="16" cy="14" r="1.8" className="animate-pulse [animation-delay:150ms]" />
            <circle cx="21.5" cy="14" r="1.8" className="animate-pulse [animation-delay:300ms]" />
          </g>
        ) : (
          <path className={mark} d="M14.4 8.5h3.2v3.9h3.9v3.2h-3.9v3.9h-3.2v-3.9h-3.9v-3.2h3.9z" />
        )}
      </svg>
    </span>
  );
}
