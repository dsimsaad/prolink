export interface InboxMessageBroadcastPayload {
  conversation_id?: string;
  sender_id?: string;
  preview?: string;
  seq?: number;
  created_at?: string;
}

type MessageListener = (payload: InboxMessageBroadcastPayload) => void;
type SubscribedListener = () => void;

const messageListeners = new Set<MessageListener>();
const subscribedListeners = new Set<SubscribedListener>();

export function emitInboxMessage(payload: InboxMessageBroadcastPayload): void {
  for (const listener of messageListeners) {
    listener(payload);
  }
}

export function subscribeInboxMessage(listener: MessageListener): () => void {
  messageListeners.add(listener);
  return () => {
    messageListeners.delete(listener);
  };
}

export function emitInboxSubscribed(): void {
  for (const listener of subscribedListeners) {
    listener();
  }
}

export function subscribeInboxSubscribed(
  listener: SubscribedListener
): () => void {
  subscribedListeners.add(listener);
  return () => {
    subscribedListeners.delete(listener);
  };
}
