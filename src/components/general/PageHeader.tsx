import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: React.ReactNode;
  /** One sentence on what this page is for, in the user's words. */
  description?: React.ReactNode;
  /** Buttons or links aligned to the right on wide screens, stacked under the title on phones. */
  actions?: React.ReactNode;
  /** Optional back link or breadcrumb rendered above the title. */
  back?: React.ReactNode;
  className?: string;
}

/** The title block at the top of every signed-in page. One per page; it owns the page's only h1. */
export default function PageHeader({ title, description, actions, back, className }: PageHeaderProps) {
  return (
    <header className={cn("mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {back && <div className="mb-3">{back}</div>}
        <h1 className="text-2xl leading-tight text-foreground sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground sm:text-base">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
