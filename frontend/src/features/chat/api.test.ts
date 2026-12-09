import { expect, it, vi } from "vitest";
import { api } from "@/shared/lib/api";
import { getChats, getHistory } from "./api";
import { getSocket } from "./socket";

vi.mock("./socket", () => ({ getSocket: vi.fn() }));
vi.mock("@/shared/lib/api", async (original) => ({
  ...(await original<object>()),
  api: { get: vi.fn() },
}));
it("requests exactly 50 messages and uses the page size to find the next page", async () => {
  const chats = Array.from({ length: 50 }, (_, index) => ({
    id: index + 1,
    chatId: 7,
    senderId: 2,
    content: "Message",
    createdAt: "2026-11-04T10:00:00Z",
  }));
  vi.mocked(api.get).mockResolvedValueOnce({
    data: { data: { chats, unreadMessages: [], users: [], unreadCount: 0 } },
  });
  const signal = new AbortController().signal;
  expect((await getHistory(7, signal)).nextPage).toBe(2);
  expect(api.get).toHaveBeenCalledWith("realtime/polling/7", {
    params: { page: 1, limit: 50 },
    signal,
  });
  vi.mocked(api.get).mockResolvedValueOnce({
    data: {
      data: {
        chats: chats.slice(0, 5),
        unreadMessages: [],
        users: [],
        unreadCount: 0,
      },
    },
  });
  expect((await getHistory(7, signal, 2)).nextPage).toBeNull();
});

it("keeps pinned conversations above recent messages and restores activity order on unpin", async () => {
  const conversations = [
    { id: 1, pinnedAt: null, createdAt: "2026-11-06T00:00:00Z" },
    { id: 2, pinnedAt: "2026-11-08T00:00:00Z", createdAt: "2026-11-05T00:00:00Z" },
    { id: 3, pinnedAt: "2026-11-07T00:00:00Z", createdAt: "2026-11-04T00:00:00Z" },
    { id: 4, createdAt: "2026-11-03T00:00:00Z", messages: [{ createdAt: "2026-11-09T00:00:00Z" }] },
  ];
  const emitWithAck = vi.fn()
    .mockResolvedValueOnce(conversations)
    .mockResolvedValueOnce(conversations.map((chat) => ({ ...chat, pinnedAt: null })));
  vi.mocked(getSocket).mockReturnValue({
    connected: true,
    timeout: vi.fn(() => ({ emitWithAck })),
  } as unknown as ReturnType<typeof getSocket>);

  expect((await getChats(7)).map(({ id }) => id)).toEqual([2, 3, 4, 1]);
  expect((await getChats(7)).map(({ id }) => id)).toEqual([4, 1, 2, 3]);
});
