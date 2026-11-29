import { cn } from "@/lib/utils";

export interface DetailItem {
  label: string;
  value: React.ReactNode;
  /** Span the full row (for notes and long text). */
  wide?: boolean;
}

/** Label/value pairs for detail pages. Empty values are skipped rather than shown as blanks. */
export default function DetailList({ items, className }: { items: DetailItem[]; className?: string }) {
  const visible = items.filter((item) => item.value !== null && item.value !== undefined && item.value !== "");
  return (
    <dl className={cn("grid grid-cols-1 gap-x-8 gap-y-4 text-sm sm:grid-cols-2", className)}>
      {visible.map((item) => (
        <div key={item.label} className={item.wide ? "sm:col-span-2" : undefined}>
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="mt-0.5 break-words font-medium text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
