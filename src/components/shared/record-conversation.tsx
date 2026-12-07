"use client";

/**
 * The conversation hanging off one business record (T-340).
 *
 * One component for six modules — 收货、出场、废料出场、清运、设备、进度 — because
 * the customer's rule for this round is that every module behaves the same way
 * and the thing they must not do is drift apart. It is built from the same
 * pieces the hazard chat uses (`components/shared/conversation`), so what a
 * person sees and how recording behaves is decided in one place.
 *
 * A hazard does not use this: it keeps its own conversation, which *is* the
 * hazard rather than a panel beside it. Pointing a hazard here as well would
 * give it two chat rooms and split its evidence in half.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import {
  ConversationComposer,
  ConversationMessageList,
  FALLBACK_AUDIO_LIMIT,
  type ComposerPayload,
} from "@/components/shared/conversation";
import {
  FieldDraft,
  useClearDraft,
  useDraftState,
} from "@/components/field-staff/field-draft";
import { useAuth } from "@/components/providers/auth-provider";
import { useBellRefreshOnRead } from "@/hooks/use-bell-refresh-on-read";
import { useNewMessageTone } from "@/hooks/use-new-message-tone";
import { ApiError } from "@/interfaces/api";
import { consultantSeesConversation } from "@/lib/consultant-modules";
import {
  consultantChatClosed,
  consultantChatPoll,
  conversationClosedLine,
  listReadAfter,
  recordConversationKey,
  type ChatRecordKind,
} from "@/lib/record-chat";
import {
  getRecordConversation,
  postRecordMessage,
} from "@/services/contractor-ops.service";

/** Words for a conversation that is not about a record (找人沟通, JB104). */
export interface ConversationLabels {
  /** The heading, in place of 「事项沟通 · <reference>」. */
  title?: string;
  /** Said while nobody has written, in place of the record's sentence. */
  empty?: string;
}

export function RecordConversationPanel({
  kind,
  recordId,
  labels,
  chat = false,
}: {
  kind: ChatRecordKind;
  recordId: string;
  labels?: ConversationLabels;
  /**
   * The whole height, like a chat app (JB127, 客户 11-07 事项 7: 「把他的页面
   * 扩大好像微信上聊天」): bubbles that scroll, the box fixed at the bottom.
   */
  chat?: boolean;
}) {
  // JB159: with no message box (read only, closed) there is nothing to keep,
  // so the draft's 「你填写的内容会保存在这台设备上。」 is not said. The same
  // query the conversation below reads; it says when that failed.
  // JB210 (Lucas 11-16 Q2 = A): a consultant sees only the conversations he
  // takes part in - not the contractor's own talk on its records.
  const { user } = useAuth();
  const shown = consultantSeesConversation(user?.account_type, kind);
  // query-failure: the conversation below answers for it; this only hides the draft line
  const conversation = useQuery({
    queryKey: recordConversationKey(kind, recordId),
    queryFn: () => getRecordConversation(kind, recordId),
    enabled: shown,
  });
  const noComposer = Boolean(conversationClosedLine(conversation.data?.closed, kind));
  if (!shown) return null;
  return (
    // The draft scope is per record, so a half-typed question on one delivery
    // is not offered back on the next one.
    <FieldDraft scope={`record-conversation:${kind}:${recordId}`} fill={chat} quiet={noComposer}>
      <RecordConversationContent kind={kind} recordId={recordId} labels={labels} chat={chat} />
    </FieldDraft>
  );
}

function RecordConversationContent({
  kind,
  recordId,
  labels,
  chat,
}: {
  kind: ChatRecordKind;
  recordId: string;
  labels?: ConversationLabels;
  chat: boolean;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [body, setBody] = useDraftState("body", "");
  const [file, setFile] = useDraftState<File | null>("file", null);
  const clearDraft = useClearDraft();
  // 「需要继续整改」 (ID11): never kept in the draft - it is armed for one send.
  const [moreWork, setMoreWork] = useState(false);
  const { user } = useAuth();
  // JB224 audit F4: a send refused because head office closed the
  // consultant's conversations here - its sentence, kept; nothing is read again.
  const [shutOut, setShutOut] = useState<string | null>(null);

  const { data, isLoading, isLoadingError, error } = useQuery({
    queryKey: recordConversationKey(kind, recordId),
    queryFn: () => getRecordConversation(kind, recordId),
    enabled: shutOut === null,
    // JB224 audit F7: a reply reaches a consultant waiting on it.
    refetchInterval: (query) => consultantChatPoll(user?.account_type, Boolean(query.state.error)),
  });
  // Reading the conversation settles this reader's chat notice for it on the
  // server (2026-10-09); the red dot is re-read when it did.
  useBellRefreshOnRead(data);
  // JB224 audit F6: and it is marked read - 「沟通记录」's red number for it is
  // re-read at once (opened, or a new message).
  const count = data?.messages.length;
  useEffect(() => {
    const list = listReadAfter(kind);
    if (list && count !== undefined) void queryClient.invalidateQueries({ queryKey: list });
  }, [kind, recordId, count, queryClient]);
  // Somebody else's new message rings while the chat is open (JB36).
  useNewMessageTone(data?.messages, user?.id);

  const limit = data?.audio_seconds_limit ?? FALLBACK_AUDIO_LIMIT;

  const send = useMutation({
    mutationFn: ({ payload, sendBack }: { payload: ComposerPayload; sendBack: boolean }) =>
      postRecordMessage(kind, recordId, {
        ...payload,
        ...(sendBack ? { needs_more_work: true } : {}),
      }),
    onSuccess: (_message, { sendBack }) => {
      setBody("");
      setFile(null);
      clearDraft();
      void queryClient.invalidateQueries({
        queryKey: recordConversationKey(kind, recordId),
      });
      if (sendBack) {
        // Back to 待处理: the task lists and its own detail say so now.
        setMoreWork(false);
        void queryClient.invalidateQueries({ queryKey: ["field-tasks"] });
        void queryClient.invalidateQueries({ queryKey: ["my-tasks"] });
      }
    },
    // Finished by somebody else while this screen was open (D-278): refetch,
    // so the composer is replaced by the reason instead of refusing again.
    // JB224 audit F4: the same when the consultant's 「沟通记录」 closed.
    onError: (reason) => {
      const closed = consultantChatClosed(reason);
      if (closed) {
        setShutOut(closed);
        return;
      }
      if (
        reason instanceof ApiError &&
        (reason.code === "conversation_closed" || reason.code === "chat_consultant_off")
      ) {
        void queryClient.invalidateQueries({
          queryKey: recordConversationKey(kind, recordId),
        });
      }
    },
  });

  // JB224 audit F4: the consultant's own conversation, closed by head office
  // or an ended grant - who closed it and whom to ask, not 「请重试」; the
  // builder keeps it.
  const closedForMe = shutOut ?? consultantChatClosed(error);
  if (closedForMe) {
    return (
      <p role="alert" className="rounded-md border p-4 text-sm text-destructive" data-chat-shut>
        {closedForMe}
      </p>
    );
  }

  if (isLoading) {
    return (
      <div className="rounded-md border p-4 text-sm text-muted-foreground">
        {t("common.loading")}
      </div>
    );
  }

  // Said rather than shown as an empty thread: a conversation that failed to
  // load and one that nobody has started look identical otherwise, and only
  // one of them means "go ahead and ask your question".
  if (isLoadingError || !data) {
    return (
      <p role="alert" className="rounded-md border p-4 text-sm text-destructive">
        {t("recordChat.failed")}
      </p>
    );
  }

  const closedLine = conversationClosedLine(data.closed, kind);

  if (chat) {
    return (
      <div className="flex h-full min-h-0 flex-col" data-chat-room>
        <ChatScroll count={data.messages.length}>
          <ConversationMessageList
            messages={data.messages}
            emptyLabel={labels?.empty ?? t("recordChat.empty")}
            reference={data.reference}
            mineId={user?.id}
          />
        </ChatScroll>
        {/* Only the phone's full-screen chat room (JB361): above the home
            indicator in the Home Screen app, right on the keyboard while
            typing (`--mse-safe-bottom` is 0 then, and in a browser tab). */}
        <div className="shrink-0 border-t bg-background p-3 pb-[calc(0.75rem+var(--mse-safe-bottom))] pl-[max(0.75rem,var(--mse-safe-left))] pr-[max(0.75rem,var(--mse-safe-right))]">
          {closedLine ? (
            <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
              {t(closedLine)}
            </p>
          ) : (
            <ConversationComposer
              body={body}
              setBody={setBody}
              file={file}
              setFile={setFile}
              limit={limit}
              sending={send.isPending}
              onSend={(payload) => send.mutate({ payload, sendBack: false })}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">
        {labels?.title ?? t("recordChat.title", { reference: data.reference })}
      </h3>

      {/* 左右对话 (JB190, Lucas 11-13: 「沟通采用左右沟通」, with the client's
          photo of 沟通记录): the reader's own messages on the right, everybody
          else's on the left - the bubbles the phone's chat has had since
          JB127, now also on the office's 沟通记录 page and in every record's
          沟通记录 panel. Nothing else of the panel changes. */}
      <ConversationMessageList
        messages={data.messages}
        emptyLabel={labels?.empty ?? t("recordChat.empty")}
        reference={data.reference}
        mineId={user?.id}
      />

      {/* A finished record keeps its whole history and loses only the way to
          add to it - text, voice, photo, file and send all go together, and
          the reason is said (D-278). */}
      {closedLine ? (
        <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
          {t(closedLine)}
        </p>
      ) : (
        <ConversationComposer
          body={body}
          setBody={setBody}
          file={file}
          setFile={setFile}
          limit={limit}
          sending={send.isPending}
          onSend={(payload) =>
            send.mutate({
              payload,
              sendBack: Boolean(data.can_request_more_work) && moreWork,
            })
          }
          moreWork={
            data.can_request_more_work
              ? { on: moreWork, onChange: setMoreWork }
              : undefined
          }
        />
      )}
    </div>
  );
}

/** The messages' own scroll, kept at the newest one as they arrive (JB127). */
function ChatScroll({ count, children }: { count: number; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement | null>(null);
  const atNewest = useRef(true);
  useEffect(() => {
    const node = box.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [count]);
  // JB361 (客户 12-07 事项 14 「部分页面内容被遮挡」): the room shrinks when the
  // keyboard comes up (it is sized to what is visible); whoever was reading
  // the newest message keeps it in view instead of it sliding under the box.
  useEffect(() => {
    const node = box.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const onScroll = () => {
      atNewest.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48;
    };
    const observer = new ResizeObserver(() => {
      if (atNewest.current) node.scrollTop = node.scrollHeight;
    });
    node.addEventListener("scroll", onScroll, { passive: true });
    observer.observe(node);
    return () => {
      node.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);
  return (
    <div ref={box} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/30 p-3">
      {children}
    </div>
  );
}
