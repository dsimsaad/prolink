"use client";

import "@/styles/chat.css";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageSquare, WifiOff } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { usePortalViewer } from "@/components/shell/shell-context";
import { createClient } from "@/utils/supabase/client";
import { CHAT_EDIT_WINDOW_MS } from "@/lib/chat/config";
import { useInbox } from "@/lib/chat/use-inbox";
import { useThread } from "@/lib/chat/use-thread";
import type { ChatAttachment, ChatMessage } from "@/lib/chat/types";
import { ConversationList } from "@/components/chat/conversation-list";
import { DetailsPanel } from "@/components/chat/details-panel";
import { MessageComposer } from "@/components/chat/message-composer";
import { MessageList } from "@/components/chat/message-list";
import { ThreadHeader } from "@/components/chat/thread-header";
import { ThreadSearch } from "@/components/chat/thread-search";
import { useLanguage } from "@/lib/i18n/LanguageContext";

const ImageLightbox = dynamic(
  () =>
    import("@/components/chat/image-lightbox").then((m) => m.ImageLightbox),
  { ssr: false }
);

const ReportDialog = dynamic(
  () => import("@/components/chat/report-dialog").then((m) => m.ReportDialog),
  { ssr: false }
);

const DIAGNOSTICS_ENABLED = process.env.NEXT_PUBLIC_CHAT_DIAGNOSTICS === "1";

const LazyDiagnosticsPanel = DIAGNOSTICS_ENABLED
  ? dynamic(() =>
      import("@/components/chat/diagnostics-panel").then(
        (m) => m.DiagnosticsPanel
      )
    )
  : null;

interface ChatAppProps {
  basePath: "/dashboard/messages" | "/pro/messages";
  portal: "customer" | "professional";
  userId: string;
  userName: string;
  initialConversationId?: string | null;
}

function ChatThreadPane({
  conversationId,
  portal,
  userId,
  userName,
  onBack,
  onConversationRead,
  onMessageSummary,
}: {
  conversationId: string;
  portal: "customer" | "professional";
  userId: string;
  userName: string;
  onBack: () => void;
  onConversationRead: (conversationId: string, seq: number) => void;
  onMessageSummary: (
    conversationId: string,
    patch: {
      last_message_seq: number;
      last_message_preview: string;
      last_message_at: string;
      last_message_sender_id: string;
    }
  ) => void;
}) {
  const { toast } = useToast();
  const { t, pick } = useLanguage();
  const thread = useThread(conversationId, userId, {
    diagnosticsEnabled: DIAGNOSTICS_ENABLED,
    onConversationRead,
    onMessageSummary,
  });

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [jumpTargetId, setJumpTargetId] = useState<string | null>(null);

  const [reportState, setReportState] = useState<{
    open: boolean;
    messageId: string | null;
  }>({ open: false, messageId: null });

  const [lightboxState, setLightboxState] = useState<{
    open: boolean;
    items: { attachment: ChatAttachment; url: string }[];
    index: number;
  }>({ open: false, items: [], index: 0 });

  const {
    messages: threadMessages,
    loadAroundSeq,
    loadOlder,
    toggleReaction,
    retryFailedMessage,
  } = thread;
  const threadMessagesRef = useRef(threadMessages);
  useEffect(() => {
    threadMessagesRef.current = threadMessages;
  }, [threadMessages]);

  const handleJumpToMessage = useCallback(
    async (messageId: string, seq?: number) => {
      const exists = threadMessagesRef.current.some((m) => m.id === messageId);
      if (!exists && seq) {
        await loadAroundSeq(seq);
      } else if (!exists) {
        // Fallback: load older pages once if reply target wasn't in window
        await loadOlder();
      }
      setJumpTargetId(messageId);
    },
    [loadAroundSeq, loadOlder]
  );

  const handleRequestEditLast = useCallback(() => {
    if (thread.isDisputed || thread.isClosed) return;
    const now = Date.now();
    const msgs = threadMessagesRef.current;
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      const m = msgs[i];
      if (
        m.sender_id === userId &&
        m.delivery_status === "sent" &&
        !m.deleted_at &&
        now - new Date(m.created_at).getTime() <= CHAT_EDIT_WINDOW_MS
      ) {
        setReplyTo(null);
        setEditingMessage(m);
        return;
      }
    }
  }, [thread.isDisputed, thread.isClosed, userId]);

  const handleReact = useCallback(
    (messageId: string, emoji: string) => {
      void toggleReaction(messageId, emoji).catch((err) => {
        toast({
          title: "Reaction failed",
          description: err instanceof Error ? err.message : "Try again.",
          tone: "error",
        });
      });
    },
    [toggleReaction, toast]
  );

  const handleJumpDone = useCallback(() => setJumpTargetId(null), []);
  const handleReply = useCallback((m: ChatMessage) => {
    setEditingMessage(null);
    setReplyTo(m);
  }, []);
  const handleEdit = useCallback((m: ChatMessage) => {
    setReplyTo(null);
    setEditingMessage(m);
  }, []);
  const handleRetryFailed = useCallback(
    (cId: string) => {
      void retryFailedMessage(cId);
    },
    [retryFailedMessage]
  );
  const handleReportMessage = useCallback(
    (m: ChatMessage) => setReportState({ open: true, messageId: m.id }),
    []
  );
  const handleOpenLightbox = useCallback(
    (items: { attachment: ChatAttachment; url: string }[], index: number) =>
      setLightboxState({ open: true, items, index }),
    []
  );

  if (thread.loading && !thread.detail) {
    return (
      <div className="flex h-full flex-col bg-[var(--md-surface)] p-4 space-y-4">
        <div className="flex items-center gap-3 border-b border-[var(--md-outline-variant)] pb-3">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="space-y-2 flex-1">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56" />
          </div>
        </div>
        <div className="flex-1 space-y-4 py-2">
          <Skeleton className="h-14 w-3/4 rounded-[12px]" />
          <Skeleton className="h-14 w-2/3 rounded-[12px]" />
          <Skeleton className="h-14 w-1/2 rounded-[12px]" />
        </div>
      </div>
    );
  }

  if (thread.error || !thread.detail) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--md-surface)] p-6">
        <ErrorState
          title="Could not open conversation"
          message={thread.error || "Conversation is unavailable."}
          onRetry={() => void thread.reload()}
        />
      </div>
    );
  }

  const detail = thread.detail;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 overflow-hidden">
      {/* Main thread column */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[var(--md-surface)]">
        <ThreadHeader
          detail={detail}
          portal={portal}
          otherOnline={thread.otherOnline}
          searchOpen={searchOpen}
          detailsOpen={detailsOpen}
          diagnosticsEnabled={DIAGNOSTICS_ENABLED}
          onBack={onBack}
          onToggleSearch={() => setSearchOpen((v) => !v)}
          onToggleDetails={() => setDetailsOpen((v) => !v)}
          onOpenReport={() => setReportState({ open: true, messageId: null })}
          onOpenDiagnostics={
            DIAGNOSTICS_ENABLED
              ? () => setDiagnosticsOpen((v) => !v)
              : undefined
          }
        />

        {/* Connection status banner (hidden when connected) */}
        {thread.connectionState === "offline" && (
          <div
            role="status"
            className="flex shrink-0 items-center justify-center gap-2 border-b border-[var(--md-outline-variant)] bg-[var(--danger-soft)] px-3 py-1.5 text-xs font-medium text-[var(--md-error)]"
          >
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {pick(
                "You are offline. Messages will send when you reconnect.",
                "آپ آف لائن ہیں۔ دوبارہ کنیکٹ ہونے پر پیغامات بھیج دیے جائیں گے۔"
              )}
            </span>
          </div>
        )}

        {thread.connectionState === "reconnecting" && (
          <div
            role="status"
            className="flex shrink-0 items-center justify-center gap-2 border-b border-[var(--md-outline-variant)] bg-[var(--warning-soft)] px-3 py-1.5 text-xs font-medium text-[var(--warning)]"
          >
            <span
              className="chat-reconnect-dot h-2 w-2 rounded-full bg-[var(--warning)]"
              aria-hidden="true"
            />
            <span>{pick("Reconnecting...", "دوبارہ رابطہ ہو رہا ہے...")}</span>
          </div>
        )}

        {DIAGNOSTICS_ENABLED &&
          diagnosticsOpen &&
          LazyDiagnosticsPanel && (
            <LazyDiagnosticsPanel
              diagnostics={thread.diagnostics}
              onTogglePolling={thread.setPollingMode}
              onClose={() => setDiagnosticsOpen(false)}
            />
          )}

        {searchOpen && (
          <ThreadSearch
            conversationId={conversationId}
            userId={userId}
            otherUserName={detail.other_user_name}
            onSelectResult={(msgId, seq) => {
              void handleJumpToMessage(msgId, seq);
            }}
            onClose={() => setSearchOpen(false)}
          />
        )}

        <MessageList
          messages={thread.messages}
          replyTargets={thread.replyTargets}
          jobEvents={thread.jobEvents}
          signedUrls={thread.signedUrls}
          userId={userId}
          userName={userName}
          otherUserName={detail.other_user_name}
          otherOnline={thread.otherOnline}
          otherLastReadSeq={thread.otherLastReadSeq}
          otherTyping={thread.otherTyping}
          isClosed={thread.isClosed}
          closedStatusLabel={detail.job_status}
          isDisputed={thread.isDisputed}
          loading={thread.loading}
          loadingOlder={thread.loadingOlder}
          hasOlder={thread.hasOlder}
          jumpTargetId={jumpTargetId}
          onJumpDone={handleJumpDone}
          onLoadOlder={thread.loadOlder}
          onJumpToMessage={handleJumpToMessage}
          onReact={handleReact}
          onReply={handleReply}
          onEdit={handleEdit}
          onDelete={thread.deleteMessage}
          onRetryFailed={handleRetryFailed}
          onDiscardFailed={thread.discardFailedMessage}
          onReportMessage={handleReportMessage}
          onOpenLightbox={handleOpenLightbox}
          onVisibleLatestSeq={thread.markReadUpTo}
        />

        <MessageComposer
          userId={userId}
          disabled={thread.isClosed}
          disabledReason={
            thread.isDisputed
              ? t("chat.disputedLockedChat")
              : t("chat.lockedChat")
          }
          otherUserName={detail.other_user_name}
          replyTo={replyTo}
          editingMessage={editingMessage}
          autoFocusTrigger={conversationId}
          onCancelReply={() => setReplyTo(null)}
          onCancelEdit={() => setEditingMessage(null)}
          onRequestEditLast={handleRequestEditLast}
          onTyping={thread.notifyTyping}
          onSend={thread.sendMessage}
          onSaveEdit={thread.editMessage}
        />
      </div>

      {/* Desktop details right pane (320px) */}
      {detailsOpen && (
        <aside
          aria-label="Conversation details"
          className="hidden lg:flex lg:w-[320px] lg:shrink-0 lg:flex-col lg:border-l lg:border-[var(--md-outline-variant)]"
        >
          <DetailsPanel
            detail={detail}
            portal={portal}
            onClose={() => setDetailsOpen(false)}
            onOpenReport={() => setReportState({ open: true, messageId: null })}
          />
        </aside>
      )}

      {/* Tablet & Phone details drawer */}
      <Drawer
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        visibleBelow="lg"
        title="Job & chat details"
      >
        <DetailsPanel
          detail={detail}
          portal={portal}
          onOpenReport={() => {
            setDetailsOpen(false);
            setReportState({ open: true, messageId: null });
          }}
        />
      </Drawer>

      {lightboxState.open && (
        <ImageLightbox
          open={lightboxState.open}
          items={lightboxState.items}
          activeIndex={lightboxState.index}
          onChangeIndex={(next) =>
            setLightboxState((prev) => ({ ...prev, index: next }))
          }
          onClose={() =>
            setLightboxState({ open: false, items: [], index: 0 })
          }
        />
      )}

      {reportState.open && (
        <ReportDialog
          open={reportState.open}
          reporterId={userId}
          targetUserId={detail.other_user_id}
          targetUserName={detail.other_user_name}
          targetJobId={detail.job_id}
          messageId={reportState.messageId}
          onClose={() => setReportState({ open: false, messageId: null })}
        />
      )}
    </div>
  );
}

function extractConversationIdFromPath(
  pathname: string | null,
  basePath: string
): string | null {
  if (!pathname || !pathname.startsWith(`${basePath}/`)) return null;
  const segment = pathname.slice(basePath.length + 1).split("/")[0];
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function ChatApp({
  basePath,
  portal,
  userId,
  userName,
  initialConversationId = null,
}: ChatAppProps) {
  const pathname = usePathname();
  const { setUnreadMessages } = usePortalViewer();
  const { t } = useLanguage();
  const hasMessagesPath =
    pathname === basePath || Boolean(pathname?.startsWith(`${basePath}/`));
  const urlConversationId = hasMessagesPath
    ? extractConversationIdFromPath(pathname, basePath)
    : initialConversationId;

  const [selectedId, setSelectedId] = useState<string | null>(
    urlConversationId
  );
  const [prevUrlId, setPrevUrlId] = useState<string | null>(urlConversationId);
  if (prevUrlId !== urlConversationId) {
    setPrevUrlId(urlConversationId);
    setSelectedId(urlConversationId);
  }

  const inbox = useInbox(userId, selectedId);

  // Keep shell badge and browser tab prefix synced with inbox unread total
  useEffect(() => {
    if (!inbox.loading) {
      setUnreadMessages(inbox.totalUnread);
    }
  }, [inbox.loading, inbox.totalUnread, setUnreadMessages]);

  function handleSelectConversation(convId: string) {
    if (convId === selectedId) return;
    const target = inbox.conversations.find((c) => c.id === convId);
    const targetSeq = target?.last_message_seq ?? 0;
    inbox.markLocalRead(convId, targetSeq);
    if (target && target.unread_count > 0 && targetSeq > 0) {
      const supabase = createClient();
      void supabase.rpc("mark_conversation_read", {
        p_conversation_id: convId,
        p_up_to_seq: targetSeq,
      });
    }
    setSelectedId(convId);
    window.history.pushState(null, "", `${basePath}/${encodeURIComponent(convId)}`);
  }

  function handleBackToList() {
    setSelectedId(null);
    window.history.pushState(null, "", basePath);
  }

  const showThreadOnSmall = Boolean(selectedId);

  return (
    <div className="chat-root flex h-full w-full min-h-0 overflow-hidden bg-[var(--md-surface)]">
      {/* Left pane: Conversation List (360px on desktop, full width on <1024px when no thread selected) */}
      <section
        aria-label={t("chat.title")}
        className={cn(
          "h-full min-h-0 shrink-0 border-e border-[var(--md-outline-variant)]",
          showThreadOnSmall
            ? "hidden lg:block lg:w-[360px]"
            : "w-full lg:w-[360px]"
        )}
      >
        <ConversationList
          conversations={inbox.conversations}
          selectedConversationId={selectedId}
          userId={userId}
          portal={portal}
          loading={inbox.loading}
          loadingMore={inbox.loadingMore}
          hasMore={inbox.hasMore}
          error={inbox.error}
          onSelect={handleSelectConversation}
          onRetry={() => void inbox.refresh()}
          onLoadMore={() => void inbox.loadMore()}
        />
      </section>

      {/* Center + Optional Right Pane */}
      <section
        aria-label="Active conversation"
        className={cn(
          "h-full min-h-0 min-w-0 flex-1",
          showThreadOnSmall ? "flex" : "hidden lg:flex"
        )}
      >
        {selectedId ? (
          <ChatThreadPane
            key={selectedId}
            conversationId={selectedId}
            portal={portal}
            userId={userId}
            userName={userName}
            onBack={handleBackToList}
            onConversationRead={inbox.markLocalRead}
            onMessageSummary={inbox.updateLocalSummary}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[var(--md-surface-container)] p-6">
            <EmptyState
              iconTone="coral"
              icon={<MessageSquare className="h-6 w-6" />}
              title={t("chat.selectConversation")}
              description={t("chat.selectConversationDesc")}
            />
          </div>
        )}
      </section>
    </div>
  );
}
