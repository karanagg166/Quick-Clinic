import { cn } from "@/lib/utils";

/**
 * The Quick Clinic mark: a rounded cross drawn as a single stroke, set in the
 * bottle-green ink with a clay centre. Wordmark in the letterhead serif.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path
        d="M13 8.5h6v4.5h4.5v6H19v4.5h-6V19H8.5v-6H13z"
        className="fill-none stroke-primary-foreground"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="1.75" className="fill-clay" />
    </svg>
  );
}

export default function Logo({ className = "" }: { className?: string; iconClassName?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="font-serif text-xl font-semibold tracking-tight text-foreground">Quick Clinic</span>
    </span>
  );
}
