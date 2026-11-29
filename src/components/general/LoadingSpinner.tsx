import { cn } from "@/lib/utils";

interface LoadingSpinnerProps {
  /** What is loading, read to screen readers and shown under the spinner. */
  label?: string;
  className?: string;
}

/** A quiet, fast spinner. Fast rotation reads as a quicker load than a slow, decorated one. */
export default function LoadingSpinner({ label = "Loading", className }: LoadingSpinnerProps) {
  return (
    <div role="status" aria-live="polite" className={cn("flex flex-col items-center gap-3", className)}>
      <span
        aria-hidden="true"
        className="size-7 rounded-full border-2 border-border border-t-primary animate-spin [animation-duration:700ms]"
      />
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}
