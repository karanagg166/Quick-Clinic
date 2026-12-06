// Chat message model and the pure helpers that merge server, socket and optimistic copies.

export interface Message {
  id: string;
  text: string;
  senderId: string;
  senderName?: string;
  senderRole?: string;
  createdAt: string;
  status?: 'pending' | 'sent' | 'failed';
  clientMessageId?: string;
  isRead?: boolean;
}

export function reconcileMessages(prev: Message[], incoming: Message[]): Message[] {
  const result = [...prev];

  for (const msg of incoming) {
    const existingIdx = result.findIndex(
      (m) =>
        m.id === msg.id ||
        (msg.clientMessageId && m.clientMessageId === msg.clientMessageId) ||
        (msg.clientMessageId && m.id === msg.clientMessageId) ||
        (m.clientMessageId && m.clientMessageId === msg.id)
    );

    if (existingIdx !== -1) {
      const existing = result[existingIdx];
      const preferredId =
        msg.status === 'sent' && msg.id
          ? msg.id
          : existing.status === 'sent' && existing.id
          ? existing.id
          : msg.id || existing.id;

      result[existingIdx] = {
        ...existing,
        ...msg,
        id: preferredId,
        clientMessageId: msg.clientMessageId || existing.clientMessageId,
        status:
          msg.status === 'failed' || existing.status === 'failed'
            ? msg.status === 'sent' || existing.status === 'sent'
              ? 'sent'
              : 'failed'
            : msg.status || 'sent',
      };
    } else {
      result.push({
        ...msg,
        status: msg.status || 'sent',
      });
    }
  }

  // Deduplicate in case prev already had partial duplicates
  const deduplicated: Message[] = [];
  for (const msg of result) {
    const dupIdx = deduplicated.findIndex(
      (m) =>
        m.id === msg.id ||
        (msg.clientMessageId && m.clientMessageId === msg.clientMessageId) ||
        (msg.clientMessageId && m.id === msg.clientMessageId) ||
        (m.clientMessageId && m.clientMessageId === msg.id)
    );

    if (dupIdx !== -1) {
      const existing = deduplicated[dupIdx];
      const preferredId =
        msg.status === 'sent' && msg.id
          ? msg.id
          : existing.status === 'sent' && existing.id
          ? existing.id
          : msg.id || existing.id;
      deduplicated[dupIdx] = {
        ...existing,
        ...msg,
        id: preferredId,
        clientMessageId: msg.clientMessageId || existing.clientMessageId,
        status:
          msg.status === 'sent' || existing.status === 'sent'
            ? 'sent'
            : msg.status || existing.status || 'sent',
      };
    } else {
      deduplicated.push(msg);
    }
  }

  return deduplicated.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}


export function createOptimisticMessage(
  text: string,
  userId: string,
  userName?: string,
  userRole?: string
): Message {
  const clientMessageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  return {
    id: clientMessageId,
    clientMessageId,
    text,
    senderId: userId,
    senderName: userName || 'Me',
    senderRole: userRole,
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
}
