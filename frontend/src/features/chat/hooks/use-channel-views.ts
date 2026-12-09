import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { getSocket } from "../socket";
import type { Message } from "../types";
import { observeVisibleMessages } from "./observe-visible-messages";

type ChannelView = { postId: number; viewCount: number };

function channelPostId(message: Message) {
  return message.channelPostId ?? (message.channelViewCount != null ? message.id : undefined);
}

export function useChannelViews(
  chatId: number,
  container: RefObject<HTMLElement | null>,
  messages?: Message[],
) {
  const [updates, setUpdates] = useState<Map<number, number>>(() => new Map());
  const postsByMessage = useMemo(() => {
    const result = new Map<number, number>();
    for (const message of messages ?? []) {
      const postId = channelPostId(message);
      if (postId !== undefined) result.set(message.id, postId);
    }
    return result;
  }, [messages]);
  const currentPosts = useRef(postsByMessage);
  const checkVisible = useRef<() => void>(undefined);
  const enabled = postsByMessage.size > 0;

  useEffect(() => {
    currentPosts.current = postsByMessage;
    checkVisible.current?.();
  }, [postsByMessage]);

  useEffect(() => {
    const root = container.current;
    if (!enabled || !root) return;
    const socket = getSocket();
    const reported = new Set<number>();
    const pending = new Map<number, number>();
    let active = true;
    let sending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function updateCounts(entries: ChannelView[]) {
      setUpdates((previous) => {
        const next = new Map(previous);
        for (const { postId, viewCount } of entries)
          if (viewCount > (next.get(postId) ?? -1)) next.set(postId, viewCount);
        return entries.some(({ postId }) => next.get(postId) !== previous.get(postId)) ? next : previous;
      });
    }
    function onUpdate(entry: ChannelView) {
      if ([...currentPosts.current.values()].includes(entry.postId)) updateCounts([entry]);
    }
    function schedule(delay = 120) {
      if (!active || sending || timer !== undefined || !pending.size) return;
      timer = setTimeout(() => {
        timer = undefined;
        void flush();
      }, delay);
    }
    function collect() {
      if (!root || document.visibilityState !== "visible" ||
        root.closest('[aria-hidden="true"], [inert]')) return;
      for (const messageId of visibility.ids) {
        const postId = currentPosts.current.get(messageId);
        if (postId !== undefined && !reported.has(postId)) pending.set(postId, messageId);
      }
      schedule();
    }
    async function flush() {
      if (!socket.connected || !pending.size) return;
      const batch = [...pending].slice(0, 100);
      sending = true;
      let delay = 120;
      try {
        const result: ChannelView[] = await socket.timeout(8000).emitWithAck("message:view", {
          chatId,
          messageIds: batch.map(([, messageId]) => messageId),
        });
        if (!active) return;
        for (const [postId, messageId] of batch)
          if (pending.get(postId) === messageId) pending.delete(postId);
        if (Array.isArray(result)) {
          for (const { postId } of result) {
            reported.add(postId);
            pending.delete(postId);
          }
          updateCounts(result);
        }
      } catch {
        delay = 1500;
      } finally {
        sending = false;
        schedule(delay);
      }
    }

    const visibility = observeVisibleMessages(root, collect);
    const onConnect = () => schedule();
    checkVisible.current = collect;
    socket.on("message:views", onUpdate);
    socket.on("connect", onConnect);
    document.addEventListener("visibilitychange", collect);
    document.addEventListener("focusin", collect);
    return () => {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
      visibility.stop();
      checkVisible.current = undefined;
      socket.off("message:views", onUpdate);
      socket.off("connect", onConnect);
      document.removeEventListener("visibilitychange", collect);
      document.removeEventListener("focusin", collect);
    };
  }, [chatId, container, enabled]);

  return (message: Message) => {
    const postId = channelPostId(message);
    if (postId === undefined) return undefined;
    return Math.max(message.channelPost?.channelViewCount ?? message.channelViewCount ?? 0, updates.get(postId) ?? 0);
  };
}
