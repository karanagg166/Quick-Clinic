import Link from "next/link";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

export interface StatItem {
  label: string;
  value: React.ReactNode;
  /** Optional link to the list behind the number. */
  href?: string;
  /** Short note under the value, e.g. "2 need confirming". */
  hint?: string;
}

/**
 * A row of key numbers in one ruled strip. Replaces the four-coloured-cards
 * pattern: the numbers carry the weight, not the decoration.
 */
export default function StatStrip({ items, loading, className }: { items: StatItem[]; loading?: boolean; className?: string }) {
  return (
    <ul
      className={cn(
        "grid grid-cols-2 overflow-hidden rounded-xl border bg-card lg:grid-cols-4",
        "[&>*]:border-border [&>*:nth-child(odd)]:border-r lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0 [&>*:nth-child(-n+2)]:border-b lg:[&>*:nth-child(-n+2)]:border-b-0",
        className
      )}
    >
      {items.map((item) => {
        const body = (
          <>
            <p className="text-sm text-muted-foreground">{item.label}</p>
            <div className="mt-1 font-serif text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">
              {loading ? <Skeleton className="mt-1 h-8 w-16" /> : item.value}
            </div>
            {item.hint && !loading && <p className="mt-0.5 text-xs text-muted-foreground">{item.hint}</p>}
          </>
        );
        return (
          <li key={item.label}>
            {item.href ? (
              <Link href={item.href} className="block h-full p-4 transition-colors duration-150 hover:bg-muted sm:p-5">
                {body}
              </Link>
            ) : (
              <div className="h-full p-4 sm:p-5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
