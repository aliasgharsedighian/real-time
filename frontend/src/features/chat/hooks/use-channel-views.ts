import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useSessionStore } from "@/features/auth/session-store";
import { syncChannelViews, type ChannelView } from "../channel-api";
import type { Message } from "../types";
import { observeVisibleMessages } from "./observe-visible-messages";

const pollInterval = 20_000;
const batchSize = 100;

function channelPostId(message: Message) {
  return message.channelPostId ?? (message.channelViewCount != null ? message.id : undefined);
}

export function useChannelViews(
  chatId: number,
  container: RefObject<HTMLElement | null>,
  messages?: Message[],
) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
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
    if (!enabled || !root || !identity) return;
    const reported = new Set<number>();
    const pending = new Map<number, number>();
    const inFlight = new Set<number>();
    let active = true;
    let polling = false;

    function updateCounts(entries: ChannelView[]) {
      setUpdates((previous) => {
        const next = new Map(previous);
        for (const { postId, viewCount } of entries)
          if (viewCount > (next.get(postId) ?? -1)) next.set(postId, viewCount);
        return entries.some(({ postId }) => next.get(postId) !== previous.get(postId)) ? next : previous;
      });
    }
    const isVisible = () => document.visibilityState === "visible" &&
      !root.closest('[aria-hidden="true"], [inert]');

    function collect() {
      if (!isVisible()) return;
      for (const messageId of visibility.ids) {
        const postId = currentPosts.current.get(messageId);
        if (postId !== undefined && !reported.has(postId) && !inFlight.has(postId))
          pending.set(postId, messageId);
      }
    }
    async function send(batch: [number, number][], messageIds: number[]) {
      for (const [postId] of batch) {
        pending.delete(postId);
        inFlight.add(postId);
      }
      try {
        const result = await syncChannelViews(chatId, messageIds, batch.map(([, messageId]) => messageId), identity!);
        if (!active) return;
        const accounted = new Set(result.map(({ postId }) => postId));
        for (const [postId] of batch) {
          if (accounted.has(postId)) reported.add(postId);
        }
        updateCounts(result);
      } catch {
        if (active) for (const [postId, messageId] of batch) pending.set(postId, messageId);
      } finally {
        for (const [postId] of batch) inFlight.delete(postId);
      }
    }
    async function poll() {
      if (!isVisible() || polling) return;
      const messageIds = [...visibility.ids].filter((id) => currentPosts.current.has(id)).slice(0, batchSize);
      const batch = [...pending].slice(0, batchSize);
      if (!messageIds.length && !batch.length) return;
      polling = true;
      try {
        await send(batch, messageIds);
      } finally {
        polling = false;
      }
    }

    const visibility = observeVisibleMessages(root, collect);
    const flush = () => {
      const queued = [...pending];
      for (let offset = 0; offset < queued.length; offset += batchSize)
        void send(queued.slice(offset, offset + batchSize), []);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") collect();
      else flush();
    };
    const timer = setInterval(() => void poll(), pollInterval);
    checkVisible.current = collect;
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("focusin", collect);
    window.addEventListener("pagehide", flush);
    return () => {
      active = false;
      clearInterval(timer);
      flush();
      visibility.stop();
      checkVisible.current = undefined;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("focusin", collect);
      window.removeEventListener("pagehide", flush);
    };
  }, [chatId, container, enabled, identity]);

  return (message: Message) => {
    const postId = channelPostId(message);
    if (postId === undefined) return undefined;
    return Math.max(message.channelPost?.channelViewCount ?? message.channelViewCount ?? 0, updates.get(postId) ?? 0);
  };
}
