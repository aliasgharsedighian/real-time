import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { SessionContext } from "@/features/auth/session-context";
import { useSessionStore } from "@/features/auth/session-store";
import { useChatRoom } from "./use-chat-room";
import { useChannelViews } from "./use-channel-views";
import { chatKeys } from "../api";
import type { History, Message } from "../types";

const fake = vi.hoisted(() => ({
  handlers: new Map<string, (...args: never[]) => void>(),
  emit: vi.fn(),
  play: vi.fn(),
  emitWithAck: vi.fn(),
  syncViews: vi.fn(),
  intersect: (entries: unknown[]) => {
    void entries;
  },
}));
vi.mock("../channel-api", () => ({ syncChannelViews: fake.syncViews }));
vi.mock("@/shared/lib/app-sounds", () => ({ playAppSound: fake.play }));
vi.mock("../socket", () => ({
  getSocket: () => ({
    connected: true,
    connect: vi.fn(),
    emit: fake.emit,
    timeout: () => ({ emitWithAck: fake.emitWithAck }),
    on: (event: string, handler: (...args: never[]) => void) =>
      fake.handlers.set(event, handler),
    off: (event: string) => fake.handlers.delete(event),
  }),
}));

function mount(peerId?: number) {
  const cache = new QueryClient();
  const key = chatKeys.history("refresh", 7);
  cache.setQueryData<History>(key, { messages: [], users: [], unreadIds: [] });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={cache}>
      <SessionContext.Provider
        value={{
          user: { id: 1, email: "me@example.test", profile: null },
          checking: false,
          error: null,
          retry: vi.fn(),
        }}
      >
        {children}
        <div role="log" aria-label="Messages">
          <div data-message-id="8" />
        </div>
      </SessionContext.Provider>
    </QueryClientProvider>
  );
  const hook = renderHook(() => useChatRoom(7, true, peerId), { wrapper });
  return { cache, key, ...hook };
}

describe("chat room events", () => {
  it("tracks the direct peer's live block status for the current conversation", () => {
    const { result } = mount(2);
    const presence = (chatId: number, userId: number, blocked: boolean) =>
      act(() => fake.handlers.get("chat:presence")!({
        chatId,
        users: [{ userId, online: false, lastSeenAt: null, lastSeen: blocked ? "long_ago" : "month" }],
      } as never));

    presence(8, 2, true);
    presence(7, 3, true);
    expect(result.current.peerBlocked).toBe(false);
    presence(7, 2, true);
    expect(result.current.peerBlocked).toBe(true);
    presence(7, 2, false);
    expect(result.current.peerBlocked).toBe(false);
  });

  it("plays the send sound only after the server accepts the message", async () => {
    const { result } = mount();
    fake.play.mockClear();
    fake.emitWithAck.mockRejectedValueOnce(new Error("Offline"));
    await act(async () => {
      await expect(result.current.send("Hello")).rejects.toThrow("No delivery confirmation");
    });
    expect(fake.play).not.toHaveBeenCalled();

    fake.emitWithAck.mockResolvedValueOnce({
      id: 8, chatId: 7, senderId: 1, content: "Hello", createdAt: "2026-11-04T10:00:00Z",
    });
    await act(() => result.current.send("Hello"));
    expect(fake.play).toHaveBeenCalledExactlyOnceWith("messageSent");
  });

  it("updates the room and inbox totals once per confirmed read, including with unloaded unread messages", () => {
    const { cache, key } = mount();
    const inbox = chatKeys.list("refresh");
    cache.setQueryData(inbox, [{ id: 7, _count: { messages: 19 } }]);
    cache.setQueryData<History>(key, {
      messages: [],
      users: [],
      unreadIds: [8, 9],
      unreadCount: 19,
    });
    const receipt = (messageId: number, userId: number) =>
      act(() =>
        fake.handlers.get("message:read")!(
          { messageId, userId, readAt: "2026-11-04T10:00:00Z" } as never,
        ),
      );
    receipt(8, 2);
    expect(cache.getQueryData<History>(key)?.unreadIds).toEqual([8, 9]);
    receipt(8, 1);
    receipt(8, 1);
    expect(cache.getQueryData<History>(key)?.unreadIds).toEqual([9]);
    receipt(9, 1);
    expect(cache.getQueryData<History>(key)?.unreadIds).toEqual([]);
    expect(cache.getQueryData<History>(key)?.unreadCount).toBe(17);
    expect(cache.getQueryData(inbox)).toEqual([
      { id: 7, _count: { messages: 17 } },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("keeps a nonempty draft typing through idle, restores it after rejoin and stops explicitly", () => {
    vi.useFakeTimers();
    const { result, unmount } = mount();
    act(() => result.current.startTyping());
    fake.emit.mockClear();
    fake.emitWithAck.mockReset();
    act(() => vi.advanceTimersByTime(60_000));
    expect(fake.emit).not.toHaveBeenCalledWith(
      "typing:stop",
      expect.anything(),
    );
    act(() => {
      fake.handlers.get("disconnect")!();
      fake.handlers.get("connect")!();
      fake.handlers.get("chat:joined")!({ chatId: 7 } as never);
    });
    expect(fake.emit).toHaveBeenCalledWith(
      "typing:start",
      expect.objectContaining({ chatId: 7 }),
    );
    fake.emit.mockClear();
    act(() => result.current.stopTyping());
    expect(fake.emit).toHaveBeenCalledWith(
      "typing:stop",
      expect.objectContaining({ chatId: 7 }),
    );
    fake.emit.mockClear();
    act(() => fake.handlers.get("chat:joined")!({ chatId: 7 } as never));
    expect(fake.emit).not.toHaveBeenCalledWith(
      "typing:start",
      expect.anything(),
    );
    act(() => result.current.startTyping());
    fake.emit.mockClear();
    unmount();
    expect(fake.emit).toHaveBeenCalledWith(
      "typing:stop",
      expect.objectContaining({ chatId: 7 }),
    );
  });
  it("clears unloaded unread messages only after reaching the real end of the conversation", async () => {
    const { cache, key } = mount();
    const inbox = chatKeys.list("refresh");
    cache.setQueryData(inbox, [{ id: 7, _count: { messages: 19 } }]);
    const data: History = {
      messages: [{
        id: 8,
        chatId: 7,
        senderId: 2,
        content: "Last loaded message",
        createdAt: "2026-11-04T10:00:00Z",
      }],
      unreadIds: [8],
      unreadCount: 19,
      users: [],
      window: { focusId: 8, beforeId: null, afterId: 8 },
    };
    const root = document.querySelector<HTMLElement>('[role="log"]')!;
    Object.defineProperties(root, {
      clientHeight: { value: 300 },
      scrollHeight: { value: 1000 },
    });
    root.scrollTop = 700;
    act(() => cache.setQueryData(key, data));
    expect(fake.emitWithAck).not.toHaveBeenCalled();

    root.scrollTop = 250;
    act(() => cache.setQueryData(key, { ...data, window: undefined }));
    expect(fake.emitWithAck).not.toHaveBeenCalled();

    fake.emitWithAck.mockResolvedValue({ unreadCount: 0 });
    root.scrollTop = 700;
    await act(async () => root.dispatchEvent(new Event("scroll")));
    expect(fake.emitWithAck).toHaveBeenCalledExactlyOnceWith(
      "message:read-through",
      { chatId: 7, throughMessageId: 8 },
    );
    expect(cache.getQueryData<History>(key)?.unreadIds).toEqual([]);
    expect(cache.getQueryData(inbox)).toEqual([
      { id: 7, _count: { messages: 0 } },
    ]);
  });
  it("keeps new live messages out of a search window with a gap and does not mark them read", () => {
    const { cache, key } = mount();
    act(() =>
      cache.setQueryData<History>(key, {
        messages: [],
        users: [],
        unreadIds: [],
        window: { beforeId: 5, afterId: 10, focusId: 7 },
      }),
    );
    fake.emit.mockClear();
    act(() =>
      fake.handlers.get("message:new")!({
        id: 100,
        chatId: 7,
        senderId: 2,
        content: "Live",
        createdAt: "2026-11-04T12:00:00Z",
      } as never),
    );
    expect(cache.getQueryData<History>(key)?.messages).toEqual([]);
    expect(
      fake.emit.mock.calls.some(([event]) => event === "message:read"),
    ).toBe(false);
  });
  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: unknown[]) => void) {
          fake.intersect = callback;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    fake.handlers.clear();
    fake.emit.mockClear();
    useSessionStore
      .getState()
      .setTokens({ accessToken: "access", sessionId: "refresh" });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
  });
  it("appends an incoming message to normalized history and reads its actual id", () => {
    const { cache, key } = mount();
    const message: Message = {
      id: 8,
      chatId: 7,
      senderId: 2,
      content: "Hello",
      createdAt: "2026-11-03T10:00:00.000Z",
    };
    act(() => {
      fake.handlers.get("message:new")!(message as never);
      expect(
        fake.emit.mock.calls.some(([event]) => event === "message:read"),
      ).toBe(false);
      fake.intersect([
        {
          target: document.querySelector('[data-message-id="8"]'),
          isIntersecting: true,
        },
      ]);
    });
    expect(
      cache.getQueryData<History>(key)?.messages.map((entry) => entry.id),
    ).toEqual([8]);
    expect(fake.emit).toHaveBeenCalledWith("message:read", {
      chatId: 7,
      userId: 1,
      messageIds: [8],
    });
  });
  it("polls for visible channel copies every 20 seconds and flushes queued views when leaving", async () => {
    vi.useFakeTimers();
    try {
      const root = document.createElement("div");
      const copy = document.createElement("div");
      copy.dataset.messageId = "8";
      const another = document.createElement("div");
      another.dataset.messageId = "9";
      root.append(copy, another);
      const post: Message = {
        id: 8, chatId: 7, senderId: 1, content: "Forwarded", createdAt: "2026-12-09T08:00:00Z",
        channelPostId: 5, channelPost: { channelViewCount: 2 },
      };
      fake.syncViews.mockReset().mockResolvedValueOnce([{ postId: 5, viewCount: 3 }])
        .mockResolvedValueOnce([{ postId: 5, viewCount: 4 }])
        .mockResolvedValue([]);
      const container = { current: root };
      const messages = [post, { ...post, id: 9, channelPostId: 6 }];
      const { result, unmount } = renderHook(() => useChannelViews(7, container, messages));
      expect(result.current(post)).toBe(2);
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      act(() => fake.intersect([{ target: copy, isIntersecting: true }]));
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(fake.syncViews).not.toHaveBeenCalled();

      Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
      act(() => document.dispatchEvent(new Event("visibilitychange")));
      await act(() => vi.advanceTimersByTimeAsync(19_999));
      expect(fake.syncViews).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(fake.syncViews).toHaveBeenCalledExactlyOnceWith(7, [8], [8], "refresh");
      expect(result.current(post)).toBe(3);

      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(result.current(post)).toBe(4);
      expect(fake.syncViews).toHaveBeenNthCalledWith(2, 7, [8], [], "refresh");
      act(() => fake.intersect([{ target: another, isIntersecting: true }]));
      unmount();
      expect(fake.syncViews).toHaveBeenNthCalledWith(3, 7, [], [9], "refresh");
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(fake.syncViews).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
  it("does not acknowledge reading a message in a hidden tab", () => {
    mount();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    const message: Message = {
      id: 8,
      chatId: 7,
      senderId: 2,
      content: "Hello",
      createdAt: "2026-11-03T10:00:00.000Z",
    };
    act(() => {
      fake.handlers.get("message:new")!(message as never);
      fake.intersect([
        {
          target: document.querySelector('[data-message-id="8"]'),
          isIntersecting: true,
        },
      ]);
    });
    expect(
      fake.emit.mock.calls.some(([event]) => event === "message:read"),
    ).toBe(false);
  });
  it("marks a visible message after returning to the tab and never reads offscreen messages", () => {
    const { cache, key } = mount();
    act(() =>
      cache.setQueryData<History>(key, {
        users: [],
        unreadIds: [8, 9],
        messages: [
          {
            id: 8,
            chatId: 7,
            senderId: 2,
            content: "Visible",
            createdAt: "2026-11-05T10:00:00Z",
          },
          {
            id: 9,
            chatId: 7,
            senderId: 2,
            content: "Offscreen",
            createdAt: "2026-11-05T10:01:00Z",
          },
        ],
      }),
    );
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    act(() =>
      fake.intersect([
        {
          target: document.querySelector('[data-message-id="8"]'),
          isIntersecting: true,
        },
      ]),
    );
    expect(
      fake.emit.mock.calls.filter(([event]) => event === "message:read"),
    ).toHaveLength(0);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(fake.emit).toHaveBeenCalledWith("message:read", {
      chatId: 7,
      userId: 1,
      messageIds: [8],
    });
    expect(
      fake.emit.mock.calls.filter(([event]) => event === "message:read"),
    ).toHaveLength(1);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(
      fake.emit.mock.calls.filter(([event]) => event === "message:read"),
    ).toHaveLength(1);
    act(() => fake.handlers.get("message:read")!({
      chatId: 7,
      messageId: 8,
      userId: 1,
      readAt: "2026-11-05T10:02:00.000Z",
    } as never));
    act(() => fake.handlers.get("chat:joined")!({ chatId: 7 } as never));
    expect(
      fake.emit.mock.calls.filter(([event]) => event === "message:read"),
    ).toHaveLength(1);
  });
  it("rejoins the room and requests missed history after reconnect", () => {
    const { cache } = mount();
    const invalidate = vi.spyOn(cache, "invalidateQueries");
    fake.emit.mockClear();
    act(() => {
      fake.handlers.get("disconnect")!();
      fake.handlers.get("connect")!();
    });
    expect(fake.emit).toHaveBeenCalledWith("chat:join", {
      chatId: 7,
      userId: 1,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: chatKeys.history("refresh", 7),
    });
  });
  it("reads only intersecting history after reconnect, splitting large visible batches", async () => {
    const { cache, key } = mount();
    const messages: Message[] = Array.from({ length: 1001 }, (_, index) => ({
      id: index + 10,
      chatId: 7,
      senderId: 2,
      content: "Missed message",
      createdAt: "2026-11-04T10:00:00.000Z",
    }));
    await act(async () => {
      fake.handlers.get("disconnect")!();
      fake.handlers.get("connect")!();
      await cache.fetchQuery({
        queryKey: key,
        queryFn: async () => ({
          messages,
          users: [],
          unreadIds: messages.map((m) => m.id),
        }),
      });
    });
    const root = document.querySelector('[role="log"]')!;
    const entries = messages.map((message) => {
      const target = document.createElement("div");
      target.setAttribute("data-message-id", String(message.id));
      root.append(target);
      return { target, isIntersecting: true };
    });
    act(() => fake.intersect(entries));
    const reads = fake.emit.mock.calls.filter(
      ([event]) => event === "message:read",
    );
    expect(reads.map(([, payload]) => payload.messageIds.length)).toEqual([
      1000, 1,
    ]);
    expect(reads[1][1].messageIds).toEqual([1010]);
  });
});
