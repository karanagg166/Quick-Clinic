import { AlertCircle, CheckCheck, Loader } from 'lucide-react';
import type { Message } from '@/components/chat/messages';
import { renderFormattedMessage } from '@/components/chat/formatMessage';

interface MessageBubbleProps {
  message: Message;
  isMe: boolean;
  currentRole?: string;
  onRetry: (message: Message) => void;
}

/** One chat message, with its send state (sending, failed with retry, sent and read). */
export default function MessageBubble({ message, isMe, currentRole, onRetry }: MessageBubbleProps) {
  return (
    <div
        className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
    >
      <div
        className={`max-w-[80%] rounded-2xl px-3.5 py-2 transition-opacity sm:max-w-[70%] ${
          message.status === 'pending' ? 'opacity-70' : ''
        } ${
          message.status === 'failed' ? 'border border-danger-line bg-danger-soft' : ''
        } ${
          isMe && message.status !== 'failed'
            ? 'bg-primary text-primary-foreground rounded-br-md'
            : !isMe
            ? 'border bg-card text-foreground rounded-bl-md'
            : 'text-foreground rounded-br-md'
        }`}
      >
        {message.senderName && (
          <p
            className={`text-[11px] font-semibold mb-0.5 ${
              isMe && message.status !== 'failed'
                ? 'text-primary-foreground/80'
                : 'text-muted-foreground'
            }`}
          >
            {message.senderName}
          </p>
        )}
        <div className="text-sm whitespace-pre-wrap break-words leading-relaxed">
          {renderFormattedMessage(message.text, isMe, currentRole)}
        </div>
        <div
          className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] tabular-nums ${
            isMe && message.status !== 'failed'
              ? 'text-primary-foreground/70'
              : 'text-muted-foreground'
          }`}
        >
          {message.status === 'pending' && (
            <span className="flex items-center gap-1 text-warning">
              <Loader className="w-3 h-3 animate-spin" /> Sending...
            </span>
          )}
          {message.status === 'failed' && (
            <button
              type="button"
              onClick={() => onRetry(message)}
              className="flex items-center gap-1 text-danger font-semibold hover:underline cursor-pointer"
            >
              <AlertCircle className="w-3 h-3" aria-hidden="true" /> Not sent. Tap to retry
            </button>
          )}
          {(!message.status || message.status === 'sent') && (
            <span className="flex items-center gap-1">
              <span>
                {new Date(message.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              {isMe && message.isRead && (
                <span className="ml-0.5 inline-flex items-center gap-0.5 font-medium text-primary-foreground/90">
                  <CheckCheck className="size-3" aria-hidden="true" /> Read
                </span>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
