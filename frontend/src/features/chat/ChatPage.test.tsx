import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSessionStore } from "@/features/auth/session-store";
import ChatPage from "./ChatPage";
import { ChatList } from "./components/ChatList";
import { formatMessageDay, formatMessageTime } from "@/shared/lib/date";
import {
  MessageSearchProvider,
  useMessageSearch,
} from "./message-search-context";
const mocks = vi.hoisted(() => ({
  startTyping: vi.fn(),
  stopTyping: vi.fn(),
  send: vi.fn(),
  upload: vi.fn(),
  discard: vi.fn(),
  history: vi.fn(),
  search: vi.fn(),
  sidebarSearch: vi.fn(),
  window: vi.fn(),
  days: vi.fn(),
  sync: vi.fn(),
  edit: vi.fn(),
  delete: vi.fn(),
  forward: vi.fn(),
  chats: vi.fn(),
  profile: vi.fn(),
  reaction: vi.fn(),
  readReactions: vi.fn(),
  readMentions: vi.fn(),
  pins: vi.fn(),
  setPin: vi.fn(),
  saveAnimation: vi.fn(),
}));
vi.mock("@/features/auth/session-context", () => ({
  useSession: () => ({
    user: { id: 1, email: "sender@test.invalid", profile: null },
  }),
}));
vi.mock("./api", () => ({
  chatKeys: {
    history: (_: unknown, chatId: number) => ["history", chatId],
    list: () => ["chats"],
    sidebarSearch: () => ["sidebar-search"],
    pins: (_: unknown, chatId: number) => ["pinned-messages", chatId],
    readers: (_: unknown, chatId: number, id: number) => [
      "message-readers",
      chatId,
      id,
    ],
  },
  getMessageReaders: async () => [],
  getBlockedUsers: async () => [],
  setMessageReaction: (...args: unknown[]) => mocks.reaction(...args),
  readMessageReactions: (...args: unknown[]) => mocks.readReactions(...args),
  readMessageMentions: (...args: unknown[]) => mocks.readMentions(...args),
  getPinnedMessages: (...args: unknown[]) => mocks.pins(...args),
  setMessagePin: (...args: unknown[]) => mocks.setPin(...args),
  getHistory: (...args: unknown[]) => mocks.history(...args),
  syncMessages: (...args: unknown[]) => mocks.sync(...args),
  editMessage: (...args: unknown[]) => mocks.edit(...args),
  deleteMessages: (...args: unknown[]) => mocks.delete(...args),
  forwardMessages: (...args: unknown[]) => mocks.forward(...args),
  getChats: (...args: unknown[]) => mocks.chats(...args),
  getUserProfile: (...args: unknown[]) => mocks.profile(...args),
  searchMessages: (...args: unknown[]) => mocks.search(...args),
  searchSidebar: (...args: unknown[]) => mocks.sidebarSearch(...args),
  getMessageWindow: (...args: unknown[]) => mocks.window(...args),
  getMessageDays: (...args: unknown[]) => mocks.days(...args),
}));
vi.mock("./hooks/use-inbox-typing", () => ({ useInboxTyping: () => [] }));
vi.mock("./animation-api", () => ({
  animationCatalogKey: (identity?: string) => ["animation-catalog", identity],
  animationLibraryKey: (identity?: string) => ["saved-animations", identity],
  useSavedAnimations: () => ({ data: [], isError: false, refetch: vi.fn() }),
  useAnimationCatalog: () => ({ data: [], isError: false, refetch: vi.fn() }),
  useAnimationContent: () => ({ isError: false }),
  saveAnimation: (...args: unknown[]) => mocks.saveAnimation(...args),
}));
vi.mock("./hooks/use-socket-connected", () => ({ useSocketConnected: () => true }));
vi.mock("./hooks/use-chat-room", () => ({
  useChatRoom: () => ({
    connected: true,
    typing: [],
    send: mocks.send,
    startTyping: mocks.startTyping,
    stopTyping: mocks.stopTyping,
  }),
}));
vi.mock("@/features/uploads/api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useUploadPolicy: () => ({
    data: {
      avatarMaxBytes: 5e6,
      imageMaxBytes: 10e6,
      videoMaxBytes: 100e6,
      videoMaxSeconds: 300,
      audioMaxSeconds: 300,
      audioMaxBytes: 20e6,
      audioMimeTypes: ["audio/webm"],
      documentExtensions: [".zip"],
      documentMaxBytes: 100 * 1024 * 1024,
      imageMimeTypes: ["image/jpeg", "image/png"],
      videoMimeTypes: ["video/mp4"],
    },
  }),
  uploadFile: mocks.upload,
  discardFile: mocks.discard,
}));
vi.mock("@/features/uploads/Media", () => ({
  useFileUrl: (id?: string) => ({ url: id ? `blob:${id}` : undefined }),
  LocalPreview: ({ file }: { file: File }) => <p>Preview: {file.name}</p>,
  Media: () => <p>Sent attachment</p>,
}));
vi.mock("./components/ChatEmojiPicker", () => ({
  default: ({ onSelect, onSendAnimation }: {
    onSelect: (emoji: string) => void;
    onSendAnimation: (id: string) => void;
  }) => (
    <>
      <button onClick={() => onSelect("😀")}>Pick smile</button>
      <button onClick={() => onSendAnimation("sample-gif")}>Send sample GIF</button>
    </>
  ),
}));
function SearchOpener() {
  const search = useMessageSearch();
  return (
    <button onClick={() => search.setOpen(true)}>Open search panel</button>
  );
}
function setup(
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  initialPath = "/dashboard/websocket/3",
) {
  return render(
    <QueryClientProvider client={cache}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/dashboard" element={<ChatList />} />
          <Route
            path="/dashboard/websocket/:chatId"
            element={
              <MessageSearchProvider>
                <SearchOpener />
                <ChatPage />
              </MessageSearchProvider>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
async function select(type = "video/mp4") {
  const picker = await screen.findByLabelText(
    "Choose chat photo or video",
  );
  fireEvent.change(picker, {
    target: { files: [new File(["media"], "clip.mp4", { type })] },
  });
}
describe("chat attachments", () => {
  it.each(["MEMBER", "ADMIN", "OWNER"])("shows the appropriate channel composer for %s", async (role) => {
    mocks.chats.mockResolvedValue([]);
    mocks.history.mockResolvedValue({
      chat: { id: 3, isGroup: true, name: "Updates", channelVisibility: "PRIVATE", participants: [{ userId: 1, role }] },
      messages: [
        { id: 20, chatId: 3, senderId: 1, content: "Published update", createdAt: "2026-12-09T08:00:00Z", channelViewCount: 2 },
        { id: 21, chatId: 3, senderId: 2, content: "Next update", createdAt: "2026-12-09T08:01:00Z" },
      ],
      users: [],
      unreadIds: [],
      nextPage: null,
    });
    setup();
    const firstPost = await screen.findByText("Published update");
    expect(firstPost.closest("[data-message-id]")?.firstElementChild?.classList.contains("mb-4")).toBe(true);
    expect(within(screen.getByRole("log")).queryByText("Updates")).toBeNull();
    expect(screen.getByRole("img", { name: "2 views" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Seen details/ })).toBeNull();
    fireEvent.contextMenu(firstPost);
    expect(await screen.findByRole("menu")).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /View readers/ })).toBeNull();
    const composer = screen.getByPlaceholderText("Write a channel post…");
    expect(composer.closest("form")?.hidden).toBe(role === "MEMBER");
    expect(!!screen.queryByText("Only channel owners and admins can post.")).toBe(role === "MEMBER");
  });

  it("lets a subscriber react to a channel post and shows legacy photo activity as channel activity", async () => {
    mocks.chats.mockResolvedValue([]);
    mocks.history.mockResolvedValue({
      chat: { id: 3, isGroup: true, name: "Updates", channelVisibility: "PRIVATE", participants: [{ userId: 1, role: "MEMBER" }] },
      messages: [
        { id: 19, chatId: 3, senderId: 2, kind: "GROUP_PHOTO_CHANGED", content: "Alice changed the group photo.", createdAt: "2026-12-09T08:00:00Z" },
        { id: 20, chatId: 3, senderId: 2, content: "Published update", createdAt: "2026-12-09T08:01:00Z" },
      ],
      users: [],
      unreadIds: [],
      nextPage: null,
    });
    mocks.reaction.mockResolvedValue({ chatId: 3, messageId: 20, reactionVersion: 1, reactions: [{ userId: 1, emoji: "👍" }] });
    setup();
    expect(await screen.findByText("Alice changed the channel photo.")).toBeTruthy();
    fireEvent.contextMenu(screen.getByText("Published update"));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Like" }));
    await waitFor(() => expect(mocks.reaction).toHaveBeenCalledWith(3, 20, "👍"));
  });

  it("shows sidebar search sections in order and opens the exact message in its chat", async () => {
    const term = "karish nemishe kard";
    const chat = { chatId: 3, title: "Alice", avatarId: null, isSaved: false, isDeleted: false };
    const message = {
      id: 30, chatId: 3, senderId: 2, content: "karish ke nemishe kard",
      createdAt: "2026-11-04T10:00:00Z",
    };
    mocks.sidebarSearch.mockResolvedValue({
      chats: [{ ...chat, username: "alice" }],
      people: [{ id: 4, title: "Global contact", username: "karish_nemishe_kard", avatarId: null }],
      messages: [{ ...chat, ...message }],
      nextCursor: null,
    });
    const users = [{ userId: 2, user: { id: 2, email: "alice@test.invalid", profile: null } }];
    mocks.chats.mockResolvedValue([]);
    mocks.history.mockResolvedValue({
      messages: [{ ...message, id: 100, content: "Latest message" }],
      users,
      unreadIds: [],
      nextPage: null,
      chat: { id: 3, isGroup: false, participants: users },
    });
    mocks.window.mockResolvedValue({ messages: [message], beforeId: null, afterId: 30 });

    setup(undefined, "/dashboard");
    const input = screen.getByRole("textbox", { name: "Search chats, people and messages" });
    fireEvent.change(input, { target: { value: "ka" } });
    expect(screen.queryByText("Enter at least three consecutive letters or numbers.")).not.toBeNull();
    fireEvent.change(input, { target: { value: term } });
    expect(mocks.sidebarSearch).not.toHaveBeenCalled();
    await screen.findByText("@karish_nemishe_kard");
    expect(screen.getAllByRole("heading").map((heading) => heading.textContent))
      .toEqual(["Your chats", "People", "Messages"]);
    expect(mocks.sidebarSearch).toHaveBeenCalledWith(term, undefined, expect.any(AbortSignal));
    fireEvent.click(within(screen.getByRole("region", { name: "Messages" })).getByRole("link"));
    await screen.findByText(message.content);
    expect(mocks.window.mock.calls[0][1]).toEqual({ aroundId: message.id });
  });

  it("separates local calendar days, shows only message times, and jumps to an unloaded date", async () => {
    const message = (id: number, content: string, date: Date) => ({
      id,
      chatId: 3,
      senderId: 2,
      content,
      createdAt: date.toISOString(),
    });
    const before = message(
      99,
      "Before midnight",
      new Date(2026, 10, 3, 23, 59),
    );
    const after = message(100, "After midnight", new Date(2026, 10, 4, 0, 1));
    mocks.history.mockResolvedValue({
      messages: [before, after],
      users: [],
      unreadIds: [],
      nextPage: null,
    });
    mocks.days.mockResolvedValue({
      days: [{ date: "2026-11-01", messageId: 30 }],
    });
    mocks.window.mockResolvedValue({
      messages: [
        message(30, "First message of November", new Date(2026, 10, 1, 9, 0)),
      ],
      beforeId: null,
      afterId: 30,
    });
    setup();
    await screen.findByText("After midnight");
    expect(
      screen.getByRole("separator", { name: formatMessageDay("2026-11-03") }),
    ).toBeTruthy();
    expect(
      screen.getByRole("separator", { name: formatMessageDay("2026-11-04") }),
    ).toBeTruthy();
    const time = document.querySelector('[data-message-id="99"] time');
    expect(time?.textContent).toBe(formatMessageTime(before.createdAt));
    fireEvent.scroll(screen.getByRole("log"), { target: { scrollTop: 100 } });
    fireEvent.click(screen.getByRole("button", { name: /Jump to date/ }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: formatMessageDay("2026-11-01"),
      }),
    );
    await screen.findByText("First message of November");
    expect(mocks.window.mock.calls[0][1]).toEqual({ aroundId: 30 });
    expect(screen.queryByText("After midnight")).toBeNull();
  });
  it.each([false, true])(
    "opens an old server search result in a %s group chat and returns to latest messages",
    async (isGroup) => {
      const message = (id: number, content: string) => ({
        id,
        chatId: 3,
        senderId: 2,
        content,
        createdAt: "2026-11-04T10:00:00Z",
      });
      const users = [
        {
          userId: 2,
          user: { id: 2, email: "alice@test.invalid", profile: null },
        },
      ];
      mocks.history.mockResolvedValue({
        messages: [message(100, "Latest message")],
        users,
        unreadIds: [],
        nextPage: null,
        chat: { id: 3, isGroup, name: "Search group", participants: users },
      });
      mocks.search.mockResolvedValue({
        messages: [
          { ...message(30, "needle from last month"), sender: users[0].user },
        ],
        nextCursor: null,
      });
      mocks.window.mockResolvedValue({
        messages: [
          message(30, "needle from last month"),
          message(31, "Next to the old message"),
        ],
        beforeId: 30,
        afterId: 31,
      });
      setup();
      await screen.findByText("Latest message");
      fireEvent.click(
        screen.getByRole("button", { name: "Open search panel" }),
      );
      fireEvent.change(
        screen.getByRole("textbox", { name: "Search message text" }),
        { target: { value: "needle" } },
      );
      const excerpt = await screen.findByText("needle", { selector: "mark" });
      fireEvent.click(excerpt.closest("button")!);
      await screen.findByText("Next to the old message");
      await waitFor(() =>
        expect(
          document.querySelector('[data-message-id="30"]')?.className,
        ).not.toContain("ring-2"),
      );
      expect(screen.queryByText("Latest message")).toBeNull();
      expect(mocks.window.mock.calls[0][1]).toEqual({ aroundId: 30 });
      fireEvent.click(
        screen.getByRole("button", { name: "Go to latest messages" }),
      );
      await screen.findByText("Latest message");
      expect(document.querySelector('[data-message-id="30"]')).toBeNull();
    },
  );
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.history.mockResolvedValue({ messages: [], users: [], unreadIds: [] });
    mocks.pins.mockReset().mockResolvedValue([]);
    mocks.chats.mockReset().mockResolvedValue([]);
    mocks.readReactions.mockReset().mockResolvedValue(undefined);
    sessionStorage.clear();
    useSessionStore
      .getState()
      .setTokens({ accessToken: "access", sessionId: "refresh" });
    mocks.upload.mockResolvedValue({ id: "attachment-id", kind: "VIDEO" });
    mocks.discard.mockResolvedValue(undefined);
    mocks.send.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  it("keeps both sides of a direct history and removes the composer after account deletion", async () => {
    const deleted = { id: 2, email: null, profile: null, deletedAt: "2026-11-30T12:00:00Z" };
    const members = [{ id: 10, userId: 2, chatId: 3, user: deleted }];
    const chat = { id: 3, isGroup: false, participants: members };
    const messages = ["From my account", "From the deleted account"].map((content, index) => ({
      id: index + 1,
      chatId: 3,
      senderId: index + 1,
      sender: index === 1 ? deleted : undefined,
      content,
      createdAt: "2026-11-29T12:00:00Z",
    }));
    mocks.history.mockResolvedValue({ chat, messages, users: members, unreadIds: [] });
    mocks.chats.mockResolvedValue([{ ...chat, messages: [messages[1]] }]);
    setup();
    await screen.findByText("This conversation is read-only.");
    expect(screen.getByText("From my account")).toBeTruthy();
    expect(screen.getByText("From the deleted account")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(mocks.startTyping).not.toHaveBeenCalled();

    setup(undefined, "/dashboard");
    const entry = await screen.findByRole("link", { name: /Deleted Account/ });
    expect(entry.querySelector("svg.lucide-ghost")).toBeTruthy();
  });

  it("opens the original chat at an older saved source after confirming access", async () => {
    const original = {
      id: 19,
      chatId: 7,
      senderId: 2,
      content: "Original message",
      createdAt: new Date().toISOString(),
    };
    mocks.history.mockImplementation(async (chatId: number) => ({
      chat: {
        id: chatId,
        isGroup: false,
        savedOwnerId: chatId === 3 ? 1 : null,
      },
      messages:
        chatId === 3
          ? [
              {
                ...original,
                id: 81,
                chatId: 3,
                senderId: 1,
                content: "Saved copy",
                forwarded: true,
                forwardedFrom: { id: 2, username: "author_name" },
                savedFrom: { id: 19, chatId: 7 },
              },
            ]
          : [],
      users: [],
      unreadIds: [],
    }));
    mocks.window.mockRejectedValueOnce(new Error("Message unavailable"));
    mocks.window.mockResolvedValue({
      messages: [original],
      beforeId: null,
      afterId: null,
    });
    setup();
    await screen.findByText("Forwarded from author_name");
    const jump = screen.getByRole("button", { name: "Go to original message" });
    fireEvent.click(jump);
    await waitFor(() => expect(mocks.window).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Saved copy")).toBeTruthy();
    expect(mocks.history).not.toHaveBeenCalledWith(7, expect.anything());

    fireEvent.click(jump);
    await screen.findByText("Original message");
    await waitFor(() =>
      expect(
        document.querySelector('[data-message-id="19"]')?.className,
      ).toContain("outline-primary"),
    );
    expect(mocks.window).toHaveBeenCalledWith(
      7,
      { aroundId: 19 },
      expect.any(AbortSignal),
    );
  });
  it("prefetches at the tenth oldest row, shows the existing compact loader and stops at the end", async () => {
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(500);
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(5000);
    let intersect!: (entries: { isIntersecting: boolean }[]) => void;
    const observe = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof intersect) {
          intersect = callback;
        }
        observe = observe;
        disconnect = vi.fn();
      },
    );
    const messages = Array.from({ length: 50 }, (_, index) => ({
      id: index + 51,
      chatId: 3,
      senderId: 2,
      content: `Message ${index + 51}`,
      createdAt: "2026-11-04T10:00:00Z",
    }));
    let finish!: (value: unknown) => void;
    mocks.history
      .mockResolvedValueOnce({
        messages,
        users: [],
        unreadIds: [],
        nextPage: 2,
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    setup();
    await screen.findByText("Message 100");
    await waitFor(() => expect(observe).toHaveBeenCalled());
    expect(observe.mock.calls[0][0].dataset.messageId).toBe("60");
    act(() => intersect([{ isIntersecting: true }]));
    expect(mocks.history).toHaveBeenCalledTimes(1);
    fireEvent.scroll(screen.getByRole("log"), { target: { scrollTop: 300 } });
    act(() => intersect([{ isIntersecting: true }]));
    await screen.findByText("Loading earlier messages…");
    expect(mocks.history.mock.calls[1][2]).toBe(2);
    await act(async () =>
      finish({ messages: [], users: [], unreadIds: [], nextPage: null }),
    );
    await waitFor(() =>
      expect(screen.queryByText("Loading earlier messages…")).toBeNull(),
    );
    expect(
      screen.queryByRole("button", { name: "Load earlier messages" }),
    ).toBeNull();
    expect(screen.getByText("Message 100")).toBeTruthy();
  });
  it("shows one clickable sender photo per consecutive group and omits the current user's photo", async () => {
    const alice = { id: 2, email: "alice@test.invalid", profile: { firstname: "Alice", avatarId: "alice-photo" } };
    const bob = { id: 3, email: "bob@test.invalid", profile: { firstname: "Bob", avatarId: "bob-photo" } };
    const users = [alice, bob].map((user) => ({ userId: user.id, user }));
    const message = (id: number, senderId: number, content: string, createdAt = "2026-11-04T10:00:00Z") =>
      ({ id, chatId: 3, senderId, content, createdAt });
    mocks.history.mockResolvedValue({
      chat: { id: 3, isGroup: true, name: "Project group", participants: users },
      users,
      unreadIds: [11],
      messages: [
        message(1, 2, "Alice starts"),
        message(2, 2, "Alice continues"),
        message(3, 3, "Bob replies"),
        message(4, 2, "Alice returns"),
        { ...message(5, 2, "Alice changed the group"), kind: "MEMBER_ADDED" },
        message(6, 2, "Alice after activity"),
        message(7, 2, "Alice the next day", "2026-11-05T10:00:00Z"),
        message(8, 1, "My message"),
        message(9, 1, "My follow-up"),
        message(10, 2, "Alice before unread"),
        message(11, 2, "Alice unread"),
      ],
    });
    mocks.chats.mockResolvedValue([]);
    mocks.profile.mockResolvedValue(alice);
    setup();
    await screen.findByText("Alice starts");
    const row = (content: string) => within(screen.getByText(content).closest("[data-message-id]")! as HTMLElement);
    const aliceProfile = "View profile of Alice";
    expect(row("Alice starts").getByText("Alice")).toBeTruthy();
    expect(row("Alice starts").queryByRole("button", { name: aliceProfile })).toBeNull();
    expect(row("Alice continues").queryByText("Alice")).toBeNull();
    for (const content of ["Alice continues", "Alice returns", "Alice after activity", "Alice the next day", "Alice before unread", "Alice unread"]) {
      expect(row(content).getByRole("button", { name: aliceProfile }).querySelector("img")?.getAttribute("src")).toBe("blob:alice-photo");
    }
    expect(row("Bob replies").getByRole("button", { name: "View profile of Bob" })).toBeTruthy();
    for (const content of ["My message", "My follow-up"]) {
      expect(row(content).queryByRole("button", { name: /View profile of/ })).toBeNull();
      expect(row(content).queryByText("ST")).toBeNull();
    }
    fireEvent.click(row("Alice continues").getByRole("button", { name: aliceProfile }));
    expect(await screen.findByRole("dialog", { name: "User info" })).toBeTruthy();
    await waitFor(() => expect(mocks.profile).toHaveBeenCalledWith(2, expect.any(AbortSignal)));
  });

  it.each([null, 1])("keeps sender profile buttons out of the message rows with savedOwnerId=%s", async (savedOwnerId) => {
    const sender = { id: 2, email: "alice@test.invalid", profile: { firstname: "Alice", avatarId: "alice-photo" } };
    const users = [{ userId: sender.id, user: sender }];
    mocks.history.mockResolvedValue({
      chat: { id: 3, isGroup: false, savedOwnerId, participants: users },
      users,
      unreadIds: [],
      messages: [{ id: 1, chatId: 3, senderId: 2, content: "Regular message", createdAt: "2026-11-04T10:00:00Z" }],
    });
    setup();
    await screen.findByText("Regular message");
    expect(screen.queryByRole("button", { name: "View profile of Alice" })).toBeNull();
    expect(screen.queryByText("Alice")).toBeNull();
  });

  it("renders membership changes as group activity instead of sender bubbles", async () => {
    mocks.history.mockResolvedValue({
      users: [],
      unreadIds: [],
      messages: [
        {
          id: 10,
          chatId: 3,
          senderId: 2,
          kind: "MEMBER_LEFT",
          content: "Alice left the group.",
          createdAt: "2026-11-04T10:00:00.000Z",
        },
        {
          id: 11,
          chatId: 3,
          senderId: 1,
          kind: "MEMBER_REMOVED",
          content: "Owner removed Bob from the group.",
          createdAt: "2026-11-04T10:01:00.000Z",
        },
        {
          id: 12,
          chatId: 3,
          senderId: 1,
          kind: "MEMBER_ADDED",
          content: "Charlie was added to the group.",
          createdAt: "2026-11-04T10:02:00.000Z",
        },
      ],
    });
    setup();
    await screen.findByText("Alice left the group.");
    expect(screen.getByText("Owner removed Bob from the group.")).toBeTruthy();
    expect(screen.getByText("Charlie was added to the group.")).toBeTruthy();
    expect(screen.getAllByLabelText("Group activity")).toHaveLength(3);
    expect(screen.queryByLabelText("Sent")).toBeNull();
  });
  it("shows the historical group photo and opens its reaction picker", async () => {
    mocks.history.mockResolvedValue({
      users: [],
      unreadIds: [],
      messages: [
        {
          id: 15,
          chatId: 3,
          senderId: 2,
          kind: "GROUP_PHOTO_CHANGED",
          content: "Alice changed the group photo.",
          createdAt: "2026-11-13T10:00:00Z",
          attachments: [{ id: "historical-photo", kind: "IMAGE" }],
        },
        {
          id: 16,
          chatId: 3,
          senderId: 2,
          kind: "GROUP_PHOTO_REMOVED",
          content: "Alice removed the group photo.",
          createdAt: "2026-11-13T10:01:00Z",
        },
      ],
    });
    mocks.reaction.mockResolvedValue({
      messageId: 15,
      chatId: 3,
      reactionVersion: 1,
      reactions: [],
    });
    setup();
    const photo = await screen.findByRole("img", {
      name: "Updated group photo",
    });
    expect(photo.getAttribute("src")).toBe("blob:historical-photo");
    expect(screen.getByText("Alice removed the group photo.")).toBeTruthy();
    fireEvent.contextMenu(photo);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Like" }));
    await waitFor(() =>
      expect(mocks.reaction).toHaveBeenCalledWith(3, 15, "👍"),
    );
  });
  it("focuses the composer when history finishes loading, without refocusing on draft updates", async () => {
    let finish!: (value: unknown) => void;
    mocks.history.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    setup();
    expect(screen.queryByLabelText("Message")).toBeNull();
    await act(async () => finish({ messages: [], users: [], unreadIds: [] }));
    const input = await screen.findByLabelText("Message");
    expect(document.activeElement).toBe(input);
    const other = screen.getByRole("button", { name: "Open search panel" });
    other.focus();
    fireEvent.change(input, { target: { value: "draft update" } });
    expect(document.activeElement).toBe(other);
  });
  it.each(["Reply", "Edit"])(
    "keeps composer focus after choosing %s from the message menu",
    async (action) => {
      mocks.history.mockResolvedValue({
        messages: [
          {
            id: 91,
            chatId: 3,
            senderId: 1,
            content: "Original text",
            createdAt: "2026-11-05T08:00:00Z",
          },
        ],
        users: [],
        unreadIds: [],
      });
      setup();
      const input = await screen.findByLabelText("Message");
      const trigger = screen.getByRole("button", {
        name: "Message actions 91",
      });
      trigger.focus();
      fireEvent.click(trigger);
      fireEvent.click(screen.getByRole("menuitem", { name: action }));
      expect(screen.queryByRole("menu")).toBeNull();
      expect(document.activeElement).toBe(input);
    },
  );
  it("keeps mobile Enter for newlines and preserves composer focus while sending", async () => {
    const originalMatchMedia = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...originalMatchMedia(query),
      matches: query === "(pointer: coarse)",
    }));
    let finish!: () => void;
    mocks.send.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    setup();
    const input = (await screen.findByLabelText(
      "Message",
    )) as HTMLTextAreaElement;
    input.focus();
    fireEvent.change(input, { target: { value: "hello" } });
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(true);
    expect(mocks.send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(input.getAttribute("aria-busy")).toBe("true");
    expect(input.disabled).toBe(false);
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "next draft" } });
    await act(async () => finish());
    expect(input.value).toBe("next draft");
    expect(input.readOnly).toBe(false);
    expect(document.activeElement).toBe(input);
  });
  it("keeps typing for a nonempty input even after blur and stops when cleared", async () => {
    setup();
    const input = await screen.findByLabelText("Message");
    mocks.stopTyping.mockClear();
    fireEvent.change(input, { target: { value: "hello" } });
    await waitFor(() => expect(mocks.startTyping).toHaveBeenCalled());
    fireEvent.blur(input);
    expect(mocks.stopTyping).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "hello again" } });
    expect(mocks.stopTyping).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "" } });
    await waitFor(() => expect(mocks.stopTyping).toHaveBeenCalled());
  });
  it("publishes typing for restored drafts and clears it after sending", async () => {
    sessionStorage.setItem("beam-draft:1:3", "restored draft");
    setup();
    await screen.findByRole("button", { name: "Send message" });
    await waitFor(() => expect(mocks.startTyping).toHaveBeenCalled());
    mocks.stopTyping.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.stopTyping).toHaveBeenCalled());
    expect(
      (screen.getByLabelText("Message") as HTMLTextAreaElement).value,
    ).toBe("");
  });
  it("switches between microphone and send as text is entered and cleared", async () => {
    setup();
    await screen.findByRole("button", { name: "Hold to record voice message" });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "hello" },
    });
    expect(screen.getByRole("button", { name: "Send message" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "" },
    });
    expect(
      screen.getByRole("button", { name: "Hold to record voice message" }),
    ).toBeTruthy();
  });
  it("keeps the emoji picker open for repeated insertions at the caret", async () => {
    setup();
    const trigger = await screen.findByRole("button", { name: "Choose emoji, sticker or GIF" });
    const composer = screen.getByLabelText<HTMLTextAreaElement>("Message");
    fireEvent.change(composer, { target: { value: "ab" } });
    composer.setSelectionRange(1, 1);
    fireEvent.click(trigger);

    const emoji = await screen.findByRole("button", { name: "Pick smile" });
    act(() => emoji.focus());
    fireEvent.click(emoji);
    await act(async () => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    });
    expect(document.activeElement).toBe(emoji);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    for (let count = 1; count < 6; count += 1) {
      fireEvent.click(emoji);
    }
    expect(composer.value).toBe(`a${"😀".repeat(6)}b`);
    expect(screen.getAllByAltText("😀")).toHaveLength(6);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("sends a catalog GIF on its own and leaves the draft in the composer", async () => {
    setup();
    const composer = await screen.findByLabelText<HTMLTextAreaElement>("Message");
    fireEvent.change(composer, { target: { value: "Keep my draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Choose emoji, sticker or GIF" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send sample GIF" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith(
      "", undefined, undefined, undefined, "sample-gif",
    ));
    expect(composer.value).toBe("Keep my draft");
  });
  it("places the GIF timestamp and read receipt over the video", async () => {
    const createdAt = "2026-12-10T08:00:00Z";
    mocks.history.mockResolvedValue({
      chat: { id: 3, isGroup: false },
      messages: [
        {
          id: 42, chatId: 3, senderId: 1, content: "GIF", animationId: "sample-gif",
          createdAt, readStatuses: [{ userId: 2 }],
        },
      ],
      users: [],
      unreadIds: [],
    });
    setup();

    const video = await screen.findByLabelText("Sample GIF");
    const receipt = screen.getByRole("button", { name: "Seen details for message 42" });
    expect(video.closest(".message-own")).toBeNull();
    expect(receipt.querySelector(".lucide-check-check")).toBeTruthy();
    const overlay = receipt.parentElement;
    expect(overlay?.classList.contains("absolute")).toBe(true);
    expect(overlay?.querySelector("time")?.dateTime).toBe(createdAt);
    expect(overlay?.parentElement).toBe(video.parentElement);
    fireEvent.click(receipt);
    expect(await screen.findByRole("region", { name: "Message readers" })).toBeTruthy();
  });
  it.each(["right click", "touch hold"])("saves a received custom GIF after %s", async (gesture) => {
    mocks.saveAnimation.mockResolvedValue(undefined);
    mocks.history.mockResolvedValue({
      chat: { id: 3, isGroup: false },
      messages: [{
        id: 43, chatId: 3, senderId: 2, content: "GIF",
        customAnimationId: "12345678-0000-4000-8000-000000000043",
        createdAt: "2026-12-10T08:03:00Z",
      }],
      users: [],
      unreadIds: [],
    });
    setup();

    await waitFor(() => expect(document.querySelector('[data-message-id="43"]')).toBeTruthy());
    const bubble = document.querySelector('[data-message-id="43"] .message-bubble')!;
    if (gesture === "touch hold") {
      vi.useFakeTimers();
      const event = new Event("pointerdown", { bubbles: true });
      Object.assign(event, { pointerType: "touch", clientX: 100, clientY: 100 });
      fireEvent(bubble, event);
      act(() => vi.advanceTimersByTime(1000));
      vi.useRealTimers();
    } else {
      fireEvent.contextMenu(bubble);
    }
    fireEvent.click(await screen.findByRole("menuitem", { name: "Save GIF" }));
    await waitFor(() => expect(mocks.saveAnimation).toHaveBeenCalledWith(43));
  });
  it("previews a held recording on release and uploads only after confirmation", async () => {
    vi.stubGlobal("PointerEvent", MouseEvent);
    const stop = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi
          .fn()
          .mockResolvedValue({ getTracks: () => [{ stop }] }),
      },
    });
    vi.stubGlobal(
      "MediaRecorder",
      class {
        static isTypeSupported() {
          return true;
        }
        state = "inactive";
        mimeType = "audio/webm";
        ondataavailable?: (event: { data: Blob }) => void;
        onstop?: () => void;
        start() {
          this.state = "recording";
        }
        stop() {
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob(["voice"]) });
          this.onstop?.();
        }
      },
    );
    setup();
    const mic = await screen.findByRole("button", {
      name: "Hold to record voice message",
    });
    fireEvent.pointerDown(mic, { button: 0, pointerId: 1 });
    await screen.findByText(/Recording 0:00/);
    fireEvent.pointerUp(mic, { pointerId: 1 });
    await screen.findByText(/Listen to your voice message/);
    expect(stop).toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(mocks.send).toHaveBeenCalledWith("", "attachment-id"),
    );
    expect(mocks.upload.mock.calls[0][0]).toBe("files/chats/3");
    expect(mocks.upload.mock.calls[0][1].type).toBe("audio/webm");
  });
  it("sends the selected location from the attachment sheet without clearing the draft", async () => {
    setup();
    const composer = await screen.findByLabelText<HTMLTextAreaElement>("Message");
    fireEvent.change(composer, { target: { value: "Keep my draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Attach to message" }));
    fireEvent.click(screen.getByRole("button", { name: "Location" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send Location" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith(
      "📍 Location\nhttps://www.openstreetmap.org/?mlat=35.689200&mlon=51.389000", undefined, undefined,
    ));
    expect(composer.value).toBe("Keep my draft");
  });
  it("opens a location from history and keeps directions anchored to its saved coordinates", async () => {
    mocks.history.mockResolvedValue({
      chat: { id: 3, isGroup: false }, users: [], unreadIds: [],
      messages: [{ id: 39, chatId: 3, senderId: 1, createdAt: "2026-12-10T08:03:00Z",
        content: "📍 Location\nhttps://www.openstreetmap.org/?mlat=30.123456&mlon=49.222222",
        readStatuses: [{ userId: 2 }] }],
    });
    setup();
    const card = await screen.findByRole("button", { name: "Open shared location" });
    const receipt = screen.getByRole("button", { name: "Seen details for message 39" });
    expect(card.closest(".message-own")).toBeNull();
    expect(receipt.parentElement?.parentElement).toBe(card.parentElement);
    expect(receipt.parentElement?.querySelector("time")?.dateTime).toBe("2026-12-10T08:03:00Z");
    fireEvent.click(card);
    fireEvent.click(await screen.findByRole("button", { name: "Get Directions" }));
    expect(screen.getByRole("link", { name: "Google Maps" }).getAttribute("href"))
      .toContain("30.123456%2C49.222222");
  });
  it("dismisses the map with the close button and with a downward drag on its handle", async () => {
    setup();
    await screen.findByLabelText("Message");
    async function openLocation() {
      fireEvent.click(screen.getByRole("button", { name: "Attach to message" }));
      fireEvent.click(screen.getByRole("button", { name: "Location" }));
      return screen.findByRole("dialog", { name: "Location" });
    }

    let panel = await openLocation();
    fireEvent.click(within(panel).getByRole("button", { name: "Close location" }));
    await waitFor(() => expect(panel.isConnected).toBe(false));

    panel = await openLocation();
    const handle = within(panel).getByRole("button", { name: "Drag down to close location" });
    function pointer(type: string, clientY: number) {
      const event = new MouseEvent(type, { bubbles: true, clientY });
      Object.assign(event, { pointerId: 1 });
      fireEvent(handle, event);
    }
    pointer("pointerdown", 50);
    pointer("pointermove", 100);
    expect(panel.style.translate).toBe("0 50px");
    pointer("pointerup", 100);
    expect(panel.style.translate).toBe("0 0px");

    pointer("pointerdown", 50);
    pointer("pointermove", 175);
    pointer("pointerup", 175);
    await waitFor(() => expect(panel.isConnected).toBe(false));
  });
  it("offers four attachment options and sends a document through its own upload route", async () => {
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Attach to message" }));
    const menu = screen.getByRole("dialog", { name: "Attachments" });
    expect(within(menu).getAllByRole("button").map((button) => button.textContent))
      .toEqual(["Photo or video", "Document", "Location", "Music"]);

    const picker = screen.getByLabelText("Choose chat document");
    const openPicker = vi.spyOn(picker, "click");
    fireEvent.click(within(menu).getByRole("button", { name: "Document" }));
    expect(openPicker).toHaveBeenCalledOnce();

    const file = new File(["archive"], "project.ZIP");
    fireEvent.change(picker, { target: { files: [file] } });
    expect(await screen.findByText("project.ZIP")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith("", "attachment-id"));
    expect(mocks.upload.mock.calls[0].slice(0, 2)).toEqual(["files/chats/3/document", file]);
  });
  it("sends an audio file selected from the attachment picker as music", async () => {
    setup();
    const picker = await screen.findByLabelText("Choose chat music");
    const music = new File(["track"], "song.webm", { type: "audio/webm" });
    fireEvent.change(picker, { target: { files: [music] } });
    await screen.findByText("Music");
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith("", "attachment-id"));
    expect(mocks.upload.mock.calls[0].slice(0, 2)).toEqual(["files/chats/3/music", music]);
  });

  it.each([
    ["report.ZIP", "", "/document"],
    ["clip.mp4", "video/mp4", ""],
    ["song.webm", "audio/webm", "/music"],
  ])("previews a dropped %s and uploads it only after Send", async (name, type, suffix) => {
    setup();
    const log = await screen.findByRole("log", { name: "Messages" });
    const file = new File(["attachment"], name, { type });
    const dataTransfer = { types: ["Files"], files: [file], dropEffect: "none" };

    expect(fireEvent.dragOver(log, { dataTransfer })).toBe(false);
    expect(dataTransfer.dropEffect).toBe("copy");
    expect(fireEvent.drop(log, { dataTransfer })).toBe(false);
    expect(screen.getByText(name)).toBeTruthy();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith("", "attachment-id"));
    expect(mocks.upload.mock.calls[0].slice(0, 2)).toEqual([`files/chats/3${suffix}`, file]);
  });

  it("previews dropped photos and appends a pasted PNG without intercepting text paste", async () => {
    setup();
    const log = await screen.findByRole("log", { name: "Messages" });
    const composer = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(composer, { target: { value: "Existing draft" } });
    expect(fireEvent.paste(composer, { clipboardData: { files: [], items: [], types: ["text/plain"] } })).toBe(true);

    const photos = ["first.jpg", "second.jpg"].map((name) =>
      new File(["photo"], name, { type: "image/jpeg" }),
    );
    fireEvent.drop(log, { dataTransfer: { files: photos, types: ["Files"] } });
    const preview = screen.getByRole("dialog", { name: "2 photos selected" });
    const caption = within(preview).getByRole<HTMLTextAreaElement>("textbox", { name: "Caption" });
    expect(caption.value).toBe("Existing draft");

    const screenshot = new File(["captured screenshot"], "image.png", { type: "image/png" });
    const item = { kind: "file", type: "image/png", getAsFile: () => screenshot };
    expect(fireEvent.paste(caption, { clipboardData: { files: [], items: [item] } })).toBe(false);
    expect(screen.getByRole("dialog", { name: "3 photos selected" })).toBeTruthy();
    expect(within(preview).getByText("Preview: image.png")).toBeTruthy();
    expect(caption.value).toBe("Existing draft");
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("opens the screenshot preview when pasting on the chat page outside the composer", async () => {
    setup();
    await screen.findByRole("log", { name: "Messages" });
    const screenshot = new File(["captured screenshot"], "image.png", { type: "image/png" });
    expect(fireEvent.paste(document.body, { clipboardData: { files: [screenshot] } })).toBe(false);
    const preview = screen.getByRole("dialog", { name: "1 photo selected" });
    expect(within(preview).getByText("Preview: image.png")).toBeTruthy();
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("previews, adds and removes photos before sending an ordered album with one caption", async () => {
    mocks.upload
      .mockResolvedValueOnce({ id: "first", kind: "IMAGE" })
      .mockResolvedValueOnce({ id: "third", kind: "IMAGE" });
    setup();
    const picker = await screen.findByLabelText(
      "Choose chat photo or video",
    );
    const photo = (name: string) =>
      new File(["image"], name, { type: "image/jpeg" });
    fireEvent.change(picker, {
      target: { files: [photo("one.jpg"), photo("two.jpg")] },
    });
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("2 photos selected")).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Remove photo 2: two.jpg" }),
    );
    fireEvent.change(within(dialog).getByLabelText("Choose more photos"), {
      target: { files: [photo("three.jpg")] },
    });
    fireEvent.change(within(dialog).getByLabelText("Caption"), {
      target: { value: "Album caption" },
    });
    expect(mocks.upload).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(mocks.send).toHaveBeenCalledWith(
        "Album caption",
        ["first", "third"],
        undefined,
      ),
    );
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.upload.mock.calls.map(([, file]) => file.name)).toEqual([
      "one.jpg",
      "three.jpg",
    ]);
  });

  it("keeps the album visible and continues after cancelling an uploaded, active or queued photo", async () => {
    let activeSignal!: AbortSignal;
    let finishLast!: () => void;
    mocks.upload
      .mockResolvedValueOnce({ id: "first", kind: "IMAGE" })
      .mockImplementationOnce((_path, _file, signal: AbortSignal, progress) => {
        activeSignal = signal;
        progress(50);
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        });
      })
      .mockResolvedValueOnce({ id: "fourth", kind: "IMAGE" })
      .mockImplementationOnce((_path, _file, _signal, progress) => {
        progress(100);
        return new Promise((resolve) => {
          finishLast = () => resolve({ id: "fifth", kind: "IMAGE" });
        });
      });
    setup();
    const picker = await screen.findByLabelText(
      "Choose chat photo or video",
    );
    const names = ["one", "two", "three", "four", "five"];
    fireEvent.change(picker, {
      target: {
        files: names.map(
          (name) => new File(["image"], `${name}.jpg`, { type: "image/jpeg" }),
        ),
      },
    });
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Send" }),
    );
    const active = await screen.findByRole("progressbar", {
      name: "Upload progress: two.jpg",
    });
    expect(active.getAttribute("aria-valuenow")).toBe("50");
    const pending = within(screen.getByLabelText("Photo uploads"));
    for (const name of names)
      expect(pending.getByText(`Preview: ${name}.jpg`)).toBeTruthy();
    for (const name of ["one", "three", "two"]) {
      fireEvent.click(
        pending.getByRole("button", { name: `Cancel upload: ${name}.jpg` }),
      );
    }
    expect(activeSignal.aborted).toBe(true);
    expect(mocks.discard).toHaveBeenCalledWith("first");
    await pending.findByText("Processing…");
    expect(mocks.send).not.toHaveBeenCalled();
    expect(pending.getByText("Preview: four.jpg")).toBeTruthy();
    expect(pending.getByText("Preview: five.jpg")).toBeTruthy();
    await act(async () => finishLast());
    expect(mocks.upload.mock.calls.map(([, file]) => file.name)).toEqual([
      "one.jpg",
      "two.jpg",
      "four.jpg",
      "five.jpg",
    ]);
    expect(mocks.send.mock.calls).toEqual([
      ["", ["fourth", "fifth"], undefined],
    ]);
    expect(screen.queryByLabelText("Photo uploads")).toBeNull();
  });

  it("shows the peer's block error below the composer and keeps the unsent draft", async () => {
    setup();
    const composer = await screen.findByPlaceholderText("Write your message…");
    fireEvent.change(composer, { target: { value: "Unsent draft" } });
    const send = screen.getByRole("button", { name: "Send message" });
    mocks.send.mockRejectedValueOnce(new Error("This user has blocked you."));
    fireEvent.click(send);
    expect(await screen.findByText("This user has blocked you.")).toBeTruthy();
    expect((composer as HTMLTextAreaElement).value).toBe("Unsent draft");
  });

  it("continues separate photo sends after a partial failure without resending a delivered photo", async () => {
    mocks.upload
      .mockResolvedValueOnce({ id: "one", kind: "IMAGE" })
      .mockResolvedValueOnce({ id: "two", kind: "IMAGE" });
    mocks.send
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Try sending again"));
    setup();
    const picker = await screen.findByLabelText(
      "Choose chat photo or video",
    );
    fireEvent.change(picker, {
      target: {
        files: ["one", "two"].map(
          (name) => new File(["image"], `${name}.jpg`, { type: "image/jpeg" }),
        ),
      },
    });
    const dialog = screen.getByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Group photos in one message",
      }),
    );
    fireEvent.change(within(dialog).getByLabelText("Caption"), {
      target: { value: "First photo caption" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
    await screen.findByText("Try sending again");
    expect(screen.getByText("1 photo selected")).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Send" }),
    );
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(3));
    expect(mocks.send.mock.calls).toEqual([
      ["First photo caption", "one", undefined],
      ["", "two", undefined],
      ["", "two", undefined],
    ]);
    expect(mocks.upload).toHaveBeenCalledTimes(2);
  });

  it("cancels an active photo upload from the pending message and restores the selection", async () => {
    mocks.upload.mockImplementationOnce(
      (_path, _file, signal: AbortSignal, progress) =>
        new Promise((_resolve, reject) => {
          progress(35);
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        }),
    );
    setup();
    const picker = await screen.findByLabelText(
      "Choose chat photo or video",
    );
    fireEvent.change(picker, {
      target: {
        files: [new File(["image"], "photo.jpg", { type: "image/jpeg" })],
      },
    });
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Send" }),
    );
    expect(await screen.findByText("35%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel upload" }));
    await screen.findByText("1 photo selected");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("opens single photos and supports swiping, navigation and downloads in albums", async () => {
    const photo = (id: string) => ({
      id,
      kind: "IMAGE",
      mimeType: "image/webp",
      width: 120,
      height: 250,
      size: 100,
    });
    const message = (id: number, attachments: ReturnType<typeof photo>[]) => ({
      id,
      attachments,
      chatId: 3,
      senderId: 2,
      content: "Caption",
      createdAt: "2026-11-05T08:00:00Z",
    });
    mocks.history.mockResolvedValue({
      messages: [
        message(91, [photo("single")]),
        message(92, [photo("first"), photo("second")]),
      ],
      users: [],
      unreadIds: [],
    });
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Open photo" }));
    let gallery = screen.getByRole("dialog");
    expect(
      within(gallery)
        .getByRole("link", { name: "Download photo" })
        .getAttribute("href"),
    ).toBe("blob:single");
    fireEvent.click(
      within(gallery).getByRole("button", { name: "Close gallery" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Open photo 2" }));
    gallery = screen.getByRole("dialog");
    expect(within(gallery).getByText("Photo 2 of 2")).toBeTruthy();
    const firstThumbnail = within(gallery).getByRole("button", { name: "Show photo 1" });
    const secondThumbnail = within(gallery).getByRole("button", { name: "Show photo 2" });
    expect(secondThumbnail.getAttribute("aria-current")).toBe("true");
    fireEvent.click(firstThumbnail);
    expect(firstThumbnail.getAttribute("aria-current")).toBe("true");
    expect(within(gallery).getByText("Photo 1 of 2")).toBeTruthy();
    fireEvent.click(secondThumbnail);
    const track = gallery.querySelector<HTMLElement>("[data-photo-track]")!;
    const swipe = (fromX: number, toX: number, toY = 100) => {
      const start = [{ clientX: fromX, clientY: 100 }];
      fireEvent.touchStart(track, { touches: start, changedTouches: start });
      fireEvent.touchEnd(track, { changedTouches: [{ clientX: toX, clientY: toY }] });
    };
    expect(track.style.transform).toBe("translateX(-100%)");
    swipe(250, 100);
    expect(track.style.transform).toBe("translateX(-100%)");
    swipe(100, 250, 300);
    expect(track.style.transform).toBe("translateX(-100%)");
    swipe(100, 250);
    expect(track.style.transform).toBe("translateX(0%)");
    expect(within(gallery).getByRole("img", { name: "Photo 1" })).toBeTruthy();
    expect(within(gallery).queryByRole("img", { name: "Photo 2" })).toBeNull();
    swipe(250, 100);
    expect(track.style.transform).toBe("translateX(-100%)");
    expect(within(gallery).getByRole("img", { name: "Photo 2" })).toBeTruthy();
    fireEvent.click(
      within(gallery).getByRole("button", { name: "Previous photo" }),
    );
    expect(
      within(gallery)
        .getByRole("link", { name: "Download photo" })
        .getAttribute("download"),
    ).toBe("batgram-first.webp");
    fireEvent.keyDown(gallery, { key: "ArrowRight" });
    expect(
      within(gallery)
        .getByRole("link", { name: "Download photo" })
        .getAttribute("href"),
    ).toBe("blob:second");

    const openPhotoActions = () =>
      fireEvent.click(screen.getByRole("button", { name: "Photo actions" }));
    openPhotoActions();
    fireEvent.click(screen.getByRole("button", { name: "Reply" }));
    const replyPreview = screen.getByLabelText("Reply preview");
    expect(replyPreview.querySelector("img")?.getAttribute("src")).toBe("blob:second");
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "About the second photo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(mocks.send).toHaveBeenCalledWith("About the second photo", undefined, 92, "second"),
    );

    mocks.chats.mockResolvedValue([
      {
        id: 9,
        isGroup: true,
        name: "Photo destination",
        participants: [],
        messages: [],
        createdAt: "2026-11-05T08:00:00Z",
      },
    ]);
    mocks.forward.mockResolvedValue([]);
    fireEvent.click(screen.getByRole("button", { name: "Open photo 2" }));
    openPhotoActions();
    fireEvent.click(screen.getByRole("button", { name: "Forward" }));
    fireEvent.click(await screen.findByRole("button", { name: "Photo destination" }));
    await waitFor(() =>
      expect(mocks.forward).toHaveBeenCalledWith(3, [92], 9, "second"),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Open photo 1" }));
    openPhotoActions();
    fireEvent.click(screen.getByRole("button", { name: "Go to message" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("uploads a video and sends an attachment without requiring a caption", async () => {
    setup();
    await select();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(mocks.send).toHaveBeenCalledWith("", "attachment-id"),
    );
    expect(mocks.upload.mock.calls[0][0]).toBe("files/chats/3");
    await waitFor(() =>
      expect(screen.queryByText("Preview: clip.mp4")).toBeNull(),
    );
  });
  it("preserves the selected file and caption after upload failure so the user can retry", async () => {
    mocks.upload.mockRejectedValueOnce(new Error("Upload failed"));
    setup();
    await select();
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "caption" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Upload failed",
    );
    expect(screen.getByText("Preview: clip.mp4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(mocks.send).toHaveBeenCalledWith("caption", "attachment-id"),
    );
  });
  it("reuses the uploaded ID if delivery fails, preventing a second upload on retry", async () => {
    mocks.send.mockRejectedValueOnce(new Error("No confirmation"));
    setup();
    await select();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("No confirmation");
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(2));
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenLastCalledWith("", "attachment-id");
  });
  it("rejects an unsupported file before uploading", async () => {
    setup();
    await select("image/svg+xml");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Choose a JPEG",
    );
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(
      (
        screen.getByRole("button", {
          name: "Hold to record voice message",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });
  it("replies to any message, edits only own messages, restores drafts and displays edited beside the time", async () => {
    const incoming = {
      id: 1,
      chatId: 3,
      senderId: 2,
      content: "Incoming",
      createdAt: "2026-11-05T08:00:00Z",
      sender: { id: 2, username: "peer", profile: null },
    };
    const own = { ...incoming, id: 2, senderId: 1, content: "My text" };
    mocks.history.mockResolvedValue({
      messages: [incoming, own],
      users: [],
      unreadIds: [],
    });
    mocks.edit.mockResolvedValue({
      ...own,
      content: "Corrected",
      editedAt: "2026-11-05T09:00:00Z",
    });
    setup();
    await screen.findByText("Incoming");
    fireEvent.click(screen.getByRole("button", { name: "Message actions 1" }));
    expect(screen.queryByRole("menuitem", { name: "Edit" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Reply" }));
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Answer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(mocks.send).toHaveBeenCalledWith("Answer", undefined, 1),
    );
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Unsent draft" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Message actions 2" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(
      (screen.getByLabelText("Message") as HTMLTextAreaElement).value,
    ).toBe("My text");
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Corrected" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save edited message" }),
    );
    await screen.findByText("edited");
    expect(mocks.edit).toHaveBeenCalledWith(3, 2, "Corrected");
    expect(
      (screen.getByLabelText("Message") as HTMLTextAreaElement).value,
    ).toBe("Unsent draft");
  });
  it("keeps the incoming message visible within the delete popover overlay", async () => {
    mocks.history.mockResolvedValue({
      messages: [{
        id: 10,
        chatId: 3,
        senderId: 2,
        content: "Incoming to remove",
        createdAt: "2026-11-05T08:00:00Z",
      }],
      users: [],
      unreadIds: [],
    });
    mocks.delete.mockResolvedValue(undefined);
    setup();
    const text = await screen.findByText("Incoming to remove");
    const anchor = text.closest<HTMLElement>("[data-swipe-content]")!;
    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(
      new DOMRect(30, 100, 170, 48),
    );
    fireEvent.click(screen.getByRole("button", { name: "Message actions 10" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete message" });
    expect(dialog.style.top).toBe("156px");
    expect(document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]')?.style.clipPath)
      .toContain("30px 100px");
    fireEvent.click(screen.getByRole("button", { name: /Delete for me and/ }));
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith(3, [10], "everyone"));
  });

  it("selects multiple own messages and deletes the selection with confirmation", async () => {
    mocks.history.mockResolvedValue({
      messages: [1, 2].map((id) => ({
        id,
        chatId: 3,
        senderId: 1,
        content: `Selected ${id}`,
        createdAt: "2026-11-05T08:00:00Z",
      })),
      users: [],
      unreadIds: [],
    });
    mocks.delete.mockResolvedValue(undefined);
    setup();
    await screen.findByText("Selected 1");
    fireEvent.click(screen.getByRole("button", { name: "Message actions 1" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Select" }));
    fireEvent.click(screen.getByRole("button", { name: "Select message 2" }));
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent === "Delete for me",
      )!,
    );
    await waitFor(() => expect(mocks.delete).toHaveBeenCalledWith(3, [1, 2], "me"));
    await waitFor(() => expect(screen.queryByText("Selected 1")).toBeNull());
    expect(screen.queryByText("Selected 2")).toBeNull();
  });

  it("forwards a multiple-message selection to a chosen conversation", async () => {
    mocks.history.mockResolvedValue({
      messages: [1, 2].map((id) => ({
        id,
        chatId: 3,
        senderId: 1,
        content: `Forward ${id}`,
        createdAt: "2026-11-05T08:00:00Z",
      })),
      users: [],
      unreadIds: [],
    });
    mocks.chats.mockResolvedValue([
      {
        id: 9,
        isGroup: true,
        name: "Destination",
        participants: [],
        messages: [],
        createdAt: "2026-11-05T08:00:00Z",
      },
    ]);
    mocks.forward.mockResolvedValue([]);
    setup();
    await screen.findByText("Forward 1");
    fireEvent.click(screen.getByRole("button", { name: "Message actions 1" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Select" }));
    fireEvent.click(screen.getByRole("button", { name: "Select message 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Forward" }));
    fireEvent.click(await screen.findByRole("button", { name: "Destination" }));
    await waitFor(() =>
      expect(mocks.forward).toHaveBeenCalledWith(3, [1, 2], 9),
    );
    await waitFor(() => expect(screen.queryByText("2 selected")).toBeNull());
  });
  it("shows a forwarded author's name and opens that author's profile", async () => {
    mocks.history.mockResolvedValue({
      messages: [
        {
          id: 15,
          chatId: 3,
          senderId: 1,
          content: "Forwarded message",
          createdAt: "2026-11-05T08:00:00Z",
          forwarded: true,
          forwardedFrom: { id: 8, username: "author", profile: null },
        },
      ],
      users: [],
      unreadIds: [],
    });
    mocks.chats.mockResolvedValue([]);
    mocks.profile.mockResolvedValue({
      id: 8,
      username: "author",
      phoneNumber: "+123456789",
      profile: {
        firstname: "Original",
        lastname: "Author",
        address: "Profile address",
      },
    });
    setup();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "View profile of author",
      }),
    );
    await screen.findByRole("heading", { name: "Original Author" });
    expect(mocks.profile).toHaveBeenCalledWith(8, expect.any(AbortSignal));
    expect(screen.getByText("+123456789")).toBeTruthy();
    expect(screen.getByText("Profile address")).toBeTruthy();
    expect(screen.getByText("@author")).toBeTruthy();
  });
  it("opens reply preview by swiping left and preserves the draft until it is sent", async () => {
    const text =
      "A long original message\nwith several lines\nand more content to preview";
    mocks.history.mockResolvedValue({
      messages: [
        {
          id: 77,
          chatId: 3,
          senderId: 2,
          content: text,
          createdAt: "2026-11-05T08:00:00Z",
          sender: { id: 2, username: "peer", profile: null },
        },
      ],
      users: [],
      unreadIds: [],
    });
    setup();
    const message = await screen.findByText(text, {
      normalizer: (value) => value,
    });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "My draft reply" },
    });
    screen.getByLabelText("Message").blur();
    for (const [type, x] of [
      ["pointerdown", 100],
      ["pointermove", 20],
      ["pointerup", 20],
    ] as const) {
      const event = new Event(type, { bubbles: true });
      Object.assign(event, {
        pointerType: "touch",
        pointerId: 1,
        clientX: x,
        clientY: 100,
      });
      fireEvent(message, event);
    }
    expect(document.activeElement).toBe(screen.getByLabelText("Message"));
    expect(screen.getByLabelText("Reply preview").textContent).toContain(
      "Reply to peer",
    );
    expect(
      (screen.getByLabelText("Message") as HTMLTextAreaElement).value,
    ).toBe("My draft reply");
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(mocks.send).toHaveBeenCalledWith("My draft reply", undefined, 77),
    );
    await waitFor(() =>
      expect(screen.queryByLabelText("Reply preview")).toBeNull(),
    );
  });
  it("keeps the unread divider in place while updating the count, then resets it on reentry", async () => {
    const cache = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const messages = [1, 2].map((id) => ({
      id,
      chatId: 3,
      senderId: 2,
      content: `Unread example ${id}`,
      createdAt: "2026-11-05T08:00:00Z",
    }));
    const history = { messages, users: [], unreadIds: [1, 2], unreadCount: 2 };
    mocks.history.mockResolvedValue(history);
    const first = setup(cache);
    const divider = await screen.findByText("Unread messages");
    expect(divider.getAttribute("data-unread-for")).toBe("1");
    const jump = screen.getByRole("button", { name: "Go to latest messages" });
    expect(within(jump).getByText("2")).toBeTruthy();
    const remaining = { ...history, unreadIds: [2], unreadCount: 1 };
    act(() => {
      cache.setQueryData(["history", 3], remaining);
    });
    await within(jump).findByText("1");
    expect(screen.getByText("Unread messages")).toBe(divider);
    expect(divider.getAttribute("data-unread-for")).toBe("1");
    first.unmount();

    mocks.history.mockResolvedValue(remaining);
    mocks.sync.mockResolvedValue(messages);
    const second = setup(cache);
    expect(
      (await screen.findByText("Unread messages")).getAttribute("data-unread-for"),
    ).toBe("2");
    act(() => {
      cache.setQueryData(["history", 3], { ...history, unreadIds: [], unreadCount: 0 });
    });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Go to latest messages" })).toBeNull(),
    );
    expect(
      screen.getByText("Unread messages").getAttribute("data-unread-for"),
    ).toBe("2");
    second.unmount();

    mocks.history.mockResolvedValue({ ...history, unreadIds: [], unreadCount: 0 });
    setup(cache);
    await screen.findByText("Unread example 2");
    expect(screen.queryByText("Unread messages")).toBeNull();
  });

  it("shows the jump button above the bottom, scrolls to the end and hides it again", async () => {
    mocks.history.mockResolvedValue({
      messages: [
        {
          id: 1,
          chatId: 3,
          senderId: 2,
          content: "Latest content",
          createdAt: "2026-11-05T08:00:00Z",
        },
      ],
      users: [],
      unreadIds: [],
    });
    setup();
    await screen.findByText("Latest content");
    const log = screen.getByRole("log", { name: "Messages" });
    Object.defineProperties(log, {
      clientHeight: { value: 300 },
      scrollHeight: { value: 1000 },
    });
    log.scrollTop = 700;
    fireEvent.scroll(log);
    expect(
      screen.queryByRole("button", { name: "Go to latest messages" }),
    ).toBeNull();
    log.scrollTop = 300;
    fireEvent.scroll(log);
    const jump = screen.getByRole("button", { name: "Go to latest messages" });
    const scroll = vi.fn(() => {
      log.scrollTop = 700;
    });
    Object.defineProperty(log, "scrollTo", { value: scroll });
    fireEvent.click(jump);
    expect(scroll).toHaveBeenCalledWith({ top: 1000, behavior: "smooth" });
    expect(log.scrollTop).toBe(700);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Go to latest messages" }),
      ).toBeNull(),
    );
  });
  it("filters group mentions by name, inserts the selected handle and opens its profile", async () => {
    const users = [
      { userId: 2, user: { id: 2, email: null, username: "mina", profile: { firstname: "مینا" } } },
      { userId: 3, user: { id: 3, username: "reza", profile: { firstname: "Reza" } } },
      { userId: 4, user: { id: 4, profile: { firstname: "Without username" } } },
    ];
    const chat = { id: 3, isGroup: true, name: "Group", participants: users };
    mocks.chats.mockResolvedValue([chat]);
    mocks.history.mockResolvedValue({
      chat,
      users,
      messages: [{
        id: 22, chatId: 3, senderId: 3, content: "Hi @mina!",
        createdAt: "2026-11-04T10:00:00Z",
        mentions: [{ token: "@mina", userId: 2 }],
      }],
      unreadIds: [],
    });
    mocks.profile.mockResolvedValue(users[0].user);

    setup();
    const input = await screen.findByRole("textbox", { name: "Message" });
    fireEvent.change(input, { target: { value: "Hello @" } });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(2);
    fireEvent.change(input, { target: { value: "Hello @مي" } });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(input, { key: "Enter" });
    expect((input as HTMLTextAreaElement).value).toBe("Hello @mina ");
    expect(mocks.send).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "View profile of @mina" }));
    expect(await screen.findByRole("dialog", { name: "User info" })).toBeTruthy();
    expect(mocks.profile).toHaveBeenCalledWith(2, expect.any(AbortSignal));
  });

  it.each([true, false])("opens and dismisses a muted group's mention (from list=%s)", async (fromList) => {
    const chat = { id: 3, isGroup: true, muted: true, name: "Muted group", participants: [], messages: [] };
    const mention = { id: 60, chatId: 3, senderId: 2, content: "@me older message", createdAt: "2026-11-04T10:00:00Z" };
    mocks.chats.mockResolvedValue([{ ...chat, attention: { mentions: { count: 1, messageId: mention.id } } }]);
    mocks.history.mockResolvedValue({ chat, messages: [], users: [], unreadIds: [] });
    mocks.window.mockResolvedValue({ messages: [mention], beforeId: null, afterId: null });
    mocks.readMentions.mockImplementation(async () => { mocks.chats.mockResolvedValue([chat]); });

    setup(undefined, fromList ? "/dashboard" : undefined);
    const indicator = fromList
      ? await screen.findByRole("link", { name: "unread mentions (1)" })
      : await screen.findByRole("button", { name: "Go to unread mentions (1)" });
    fireEvent.click(indicator);
    await screen.findByText(mention.content);
    expect(mocks.window).toHaveBeenCalledWith(3, { aroundId: mention.id }, expect.any(AbortSignal));
    await waitFor(() => expect(mocks.readMentions).toHaveBeenCalledWith(3, mention.id));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Go to unread mentions (1)" })).toBeNull());
  });

  it("opens the exact reply from the conversation list badge", async () => {
    const group = {
      id: 3,
      isGroup: true,
      name: "Unread group",
      participants: [],
      messages: [],
      _count: { messages: 1 },
      attention: { replies: { count: 1, messageId: 60 } },
    };
    mocks.chats.mockResolvedValue([group]);
    mocks.history.mockResolvedValue({
      chat: group,
      messages: [],
      users: [],
      unreadIds: [],
    });
    mocks.window.mockResolvedValue({
      messages: [{
        id: 60,
        chatId: 3,
        senderId: 2,
        content: "Reply opened from the list",
        createdAt: "2026-11-04T10:00:00Z",
      }],
      unreadIds: [60],
      beforeId: null,
      afterId: null,
    });
    setup(undefined, "/dashboard");
    fireEvent.click(await screen.findByRole("link", { name: "unread replies (1)" }));
    await screen.findByText("Reply opened from the list");
    expect(mocks.window).toHaveBeenCalledWith(3, { aroundId: 60 }, expect.any(AbortSignal));
  });

  it.each([true, false])("jumps to unread activity in a chat with isGroup=%s", async (isGroup) => {
    const message = (id: number, senderId: number, content: string) => ({
      id, chatId: 3, senderId, content, createdAt: "2026-11-04T10:00:00Z",
    });
    const latest = message(100, 2, "Latest");
    const reply = message(60, 2, "Unread reply");
    const original = message(30, 1, "My older message");
    const chat = { id: 3, isGroup, name: "Activity chat", participants: [] };
    mocks.history.mockResolvedValue({
      chat,
      messages: [latest],
      users: [],
      unreadIds: [latest.id],
      unreadCount: 2,
    });
    const attention = {
      ...(isGroup ? { replies: { count: 1, messageId: reply.id } } : {}),
      reactions: { count: 2, messageId: original.id, reactionVersion: 4 },
    };
    mocks.chats.mockResolvedValue([{ ...chat, attention }]);
    mocks.window.mockImplementation(async (_chatId, { aroundId }) => ({
      messages: [aroundId === reply.id ? reply : original],
      unreadIds: aroundId === reply.id ? [reply.id] : [],
      beforeId: null,
      afterId: aroundId,
    }));
    mocks.readReactions.mockImplementation(async () => {
      mocks.chats.mockResolvedValue([{ ...chat, attention: { replies: attention.replies } }]);
    });
    setup();
    const reactions = await screen.findByRole("button", { name: "Go to unread reactions (2)" });
    const replies = screen.queryByRole("button", { name: "Go to unread replies (1)" });
    const latestButton = screen.getByRole("button", { name: "Go to latest messages" });
    if (isGroup) {
      expect(replies).not.toBeNull();
      expect(reactions.nextElementSibling).toBe(replies);
      expect(replies?.nextElementSibling).toBe(latestButton);
      fireEvent.click(replies!);
      await screen.findByText("Unread reply");
      expect(mocks.window).toHaveBeenLastCalledWith(3, { aroundId: reply.id }, expect.any(AbortSignal));
      expect(mocks.readReactions).not.toHaveBeenCalled();
    } else {
      expect(replies).toBeNull();
      expect(reactions.nextElementSibling).toBe(latestButton);
    }

    fireEvent.click(reactions);
    await screen.findByText("My older message");
    expect(mocks.window).toHaveBeenLastCalledWith(3, { aroundId: original.id }, expect.any(AbortSignal));
    expect(mocks.readReactions).toHaveBeenCalledWith(3, original.id, 4);
    await waitFor(() => expect(reactions.isConnected).toBe(false));
  });

  it("opens quick reactions and the expanded picker, then adds and removes a reaction", async () => {
    mocks.history.mockResolvedValue({
      messages: [
        {
          id: 73,
          chatId: 3,
          senderId: 2,
          content: "React to this",
          createdAt: "2026-11-06T09:00:00Z",
        },
      ],
      users: [],
      unreadIds: [],
    });
    mocks.reaction
      .mockResolvedValueOnce({
        chatId: 3,
        messageId: 73,
        reactionVersion: 1,
        reactions: [{ userId: 1, emoji: "🔥" }],
      })
      .mockResolvedValueOnce({
        chatId: 3,
        messageId: 73,
        reactionVersion: 2,
        reactions: [],
      });
    setup();
    fireEvent.contextMenu(await screen.findByText("React to this"));
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(6);
    fireEvent.click(screen.getByRole("menuitem", { name: "More reactions" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "🔥" }));
    const chip = await screen.findByRole("button", { name: "🔥 1 reaction" });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(mocks.reaction).toHaveBeenNthCalledWith(1, 3, 73, "🔥");
    fireEvent.click(chip);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "🔥 1 reaction" }),
      ).toBeNull(),
    );
    expect(mocks.reaction).toHaveBeenNthCalledWith(2, 3, 73, null);
  });

  it.each(["context menu", "touch hold"])(
    "shows only the selected emoji's reactors via %s without changing the reaction",
    async (gesture) => {
      mocks.history.mockResolvedValue({
        messages: [
          {
            id: 73,
            chatId: 3,
            senderId: 2,
            content: "React to this",
            createdAt: "2026-11-06T09:00:00Z",
            reactions: [
              { userId: 1, emoji: "🔥", user: { username: "alice" } },
              { userId: 2, emoji: "🔥", user: { username: "bob" } },
              { userId: 3, emoji: "👍", user: { username: "charlie" } },
            ],
          },
        ],
        users: [],
        unreadIds: [],
      });
      setup();
      const chip = await screen.findByRole("button", { name: "🔥 2 reactions" });
      if (gesture === "context menu") {
        fireEvent.contextMenu(chip);
      } else {
        const down = Object.assign(new Event("pointerdown", { bubbles: true }), {
          pointerType: "touch",
          pointerId: 1,
          clientX: 30,
          clientY: 30,
        });
        fireEvent(chip, down);
        await screen.findByRole("dialog", { name: "Reactions for 🔥" });
        fireEvent.pointerUp(chip);
        fireEvent.click(chip);
      }
      const popup = screen.getByRole("dialog", { name: "Reactions for 🔥" });
      expect(within(popup).getByText("alice")).toBeTruthy();
      expect(within(popup).getByText("bob")).toBeTruthy();
      expect(within(popup).queryByText("charlie")).toBeNull();
      expect(screen.queryByRole("menu", { name: "Chat actions" })).toBeNull();
      expect(mocks.reaction).not.toHaveBeenCalled();
    },
  );

  it("pins from the message menu, jumps from the pin list to unloaded history, and unpins", async () => {
    const latest = {
      id: 73,
      chatId: 3,
      senderId: 2,
      content: "Pin this message",
      createdAt: "2026-11-06T09:00:00Z",
    };
    const older = { ...latest, id: 30, content: "An older pin" };
    mocks.history.mockResolvedValue({
      messages: [latest],
      users: [],
      unreadIds: [],
    });
    mocks.pins.mockResolvedValue([older]);
    mocks.setPin.mockImplementation(async (_chatId, _messageId, pinned) => {
      mocks.pins.mockResolvedValue(pinned ? [latest, older] : [older]);
    });
    mocks.window.mockResolvedValue({
      messages: [older],
      beforeId: null,
      afterId: 30,
    });
    setup();
    fireEvent.contextMenu(await screen.findByText(latest.content));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pin message" }));
    await screen.findByRole("button", {
      name: /Pinned message Pin this message/,
    });
    expect(mocks.setPin).toHaveBeenCalledWith(3, 73, true);
    fireEvent.contextMenu(
      document.querySelector('[data-message-id="73"] .message-bubble')!,
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Unpin message" }));
    await screen.findByRole("button", { name: /Pinned message An older pin/ });
    expect(mocks.setPin).toHaveBeenCalledWith(3, 73, false);
    fireEvent.click(
      screen.getByRole("button", { name: "View all pinned messages" }),
    );
    await screen.findByRole("heading", { name: "1 pinned message" });
    fireEvent.click(
      screen.getByRole("button", { name: /An older pin.*Go to message/ }),
    );
    await waitFor(() => {
      expect(
        screen.queryByRole("heading", { name: "1 pinned message" }),
      ).toBeNull();
      expect(document.querySelector('[data-message-id="30"]')).toBeTruthy();
    });
    expect(mocks.window.mock.calls[0][1]).toEqual({ aroundId: 30 });
  });
});
