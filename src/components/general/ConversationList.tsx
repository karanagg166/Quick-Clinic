import Link from "next/link";
import Avatar from "@/components/general/Avatar";

export interface ConversationItem {
  id: string;
  href: string;
  /** The other person in the conversation. */
  name: string;
  lastMessage: string | null;
  lastMessageAt: string;
}

function formatWhen(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** One ruled list of conversations, newest first, each row a link to the thread. */
export default function ConversationList({ items }: { items: ConversationItem[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={item.href}
            className="flex items-center gap-4 px-4 py-3.5 transition-colors duration-150 hover:bg-muted sm:px-5"
          >
            <Avatar name={item.name} size="md" className="size-10" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium text-foreground">{item.name}</span>
                <time dateTime={item.lastMessageAt} className="shrink-0 text-xs text-muted-foreground">
                  {formatWhen(item.lastMessageAt)}
                </time>
              </span>
              <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                {item.lastMessage || "No messages yet. Say hello."}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
