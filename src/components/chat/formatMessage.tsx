// Renders chat message text: line breaks, safe links and in-app action buttons.
import React from 'react';
import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';

function sanitizeChatLinkUrl(raw: string): { href: string; isInternal: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Browsers read "/\host" as "//host", so a backslash anywhere would let an "internal"
  // link leave the site; same-origin paths never need one.
  if (/^\/(?!\/)/.test(trimmed) && !trimmed.includes('\\')) {
    return { href: trimmed, isInternal: true };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { href: parsed.href, isInternal: false };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function renderFormattedMessage(text: string, isMe: boolean, currentRole?: string) {
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|(https?:\/\/[^\s]+)|(\/(?:patient|doctor)\/[a-zA-Z0-9\-_/]+)/g;

  const elements: React.ReactNode[] = [];
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      elements.push(text.slice(lastIndex, match.index));
    }

    if (match[1] && match[2]) {
      const label = match[1];
      const safe = sanitizeChatLinkUrl(match[2]);
      if (!safe) {
        elements.push(label);
        lastIndex = pattern.lastIndex;
        continue;
      }
      let url = safe.href;
      const isInternal = safe.isInternal;

      if (currentRole === 'DOCTOR' && url.startsWith('/patient/appointments/')) {
        url = url.replace('/patient/appointments/', '/doctor/appointments/');
      } else if (currentRole === 'PATIENT' && url.startsWith('/doctor/appointments/')) {
        url = url.replace('/doctor/appointments/', '/patient/appointments/');
      }

      const isCancelAction = /cancel/i.test(label) || /cancel/i.test(url);
      const isReviewAction = /review|rate/i.test(label) || /rating|review/i.test(url);
      const isFindOrBookAction = /find|select|book|doctor|slot/i.test(label) || /findDoctors|doctor\//i.test(url);
      const isManageAction = /manage|view|appointment/i.test(label);

      if (isInternal && (isCancelAction || isReviewAction || isFindOrBookAction || isManageAction)) {
        // Cancel reads as a quiet destructive action; everything else is a plain link-button.
        // On the sender's own (green) bubble, buttons sit on a light card so they stay readable.
        const buttonVariant: 'destructive-outline' | 'outline' | 'secondary' =
          isCancelAction ? 'destructive-outline' : isMe ? 'secondary' : 'outline';
        void isReviewAction;
        void isFindOrBookAction;

        elements.push(
          <span key={match.index} className="my-2 block">
            <Button asChild variant={buttonVariant} size="sm">
              <Link href={url}>{label}</Link>
            </Button>
          </span>
        );
      } else if (isInternal) {
        elements.push(
          <Link
            key={match.index}
            href={url}
            className={`font-semibold underline underline-offset-2 hover:opacity-80 transition-opacity ${
              isMe ? 'text-primary-foreground' : 'text-primary'
            }`}
          >
            {label}
          </Link>
        );
      } else {
        elements.push(
          <a
            key={match.index}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={`font-semibold underline underline-offset-2 hover:opacity-80 transition-opacity ${
              isMe ? 'text-primary-foreground' : 'text-primary'
            }`}
          >
            {label}
          </a>
        );
      }
    } else if (match[3]) {
      const url = match[3];
      elements.push(
        <a
          key={match.index}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={`font-semibold underline underline-offset-2 break-all hover:opacity-80 transition-opacity ${
            isMe ? 'text-primary-foreground' : 'text-primary'
          }`}
        >
          {url}
        </a>
      );
    } else if (match[4]) {
      let route = match[4];
      if (currentRole === 'DOCTOR' && route.startsWith('/patient/appointments')) {
        route = route.replace('/patient/appointments', '/doctor/appointments');
      } else if (currentRole === 'PATIENT' && route.startsWith('/doctor/appointments')) {
        route = route.replace('/doctor/appointments', '/patient/appointments');
      }

      const isAppointmentsRoute = route.includes('/appointments');
      if (isAppointmentsRoute) {
        elements.push(
          <span key={match.index} className="my-1.5 block">
            <Button asChild variant={isMe ? 'secondary' : 'outline'} size="sm">
              <Link href={route}>
                <CalendarDays aria-hidden="true" /> View Appointments
              </Link>
            </Button>
          </span>
        );
      } else {
        elements.push(
          <Link
            key={match.index}
            href={route}
            className={`inline-flex items-center gap-1 font-semibold underline underline-offset-2 px-1.5 py-0.5 rounded text-xs transition-colors ${
              isMe
                ? 'bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25'
                : 'bg-accent text-accent-foreground hover:bg-accent/80'
            }`}
          >
            {route}
          </Link>
        );
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    elements.push(text.slice(lastIndex));
  }

  return elements;
}
