import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { Providers } from "./providers";
import { routes } from "./router";
import { changePassword, completePhonePassword, getCurrentUser, requestPhoneCode, revokeSession, verifyPhoneCode } from "@/features/auth/api";
import { useSessionStore } from "@/features/auth/session-store";
import { getHistory, getPinnedMessages } from "@/features/chat/api";
import { getSocket } from "@/features/chat/socket";
import { getChannelInvite, joinChannel } from "@/features/chat/channel-api";
import { clearNotificationSession } from "@/features/notifications/browser-push";
import { createTicket, listTickets, replyToTicket, ticketDetail } from "@/features/support/api";
import { api } from "@/shared/lib/api";

vi.mock("@/features/uploads/api", () => ({
  useUploadPolicy: () => ({
    data: { avatarMaxBytes: 5 * 1024 * 1024, imageMimeTypes: ["image/jpeg"] },
  }),
}));
vi.mock("@/features/auth/api", () => ({
  requestPhoneCode: vi.fn(),
  changePassword: vi.fn(),
  completePhonePassword: vi.fn(),
  signInWithPhonePassword: vi.fn(),
  verifyPhoneCode: vi.fn(),
  getCurrentUser: vi.fn(),
  revokeSession: vi.fn(),
}));
vi.mock("@/features/notifications/browser-push", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/notifications/browser-push")>(),
  clearNotificationSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/features/chat/socket", () => {
  const socket = {
    connected: true,
    on: vi.fn(),
    off: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    timeout: () => socket,
    emitWithAck: async () => [],
  };
  return { getSocket: vi.fn(() => socket), disconnectSocket: vi.fn(), setSocketActive: vi.fn() };
});
vi.mock("@/features/chat/channel-api", async (original) => ({
  ...await original<object>(),
  getChannelInvite: vi.fn(),
  joinChannel: vi.fn(),
}));
vi.mock("@/features/chat/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/chat/api")>(),
  getHistory: vi.fn(),
  getPinnedMessages: vi.fn(),
  getBlockedUsers: async () => [],
}));
vi.mock("@/features/support/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/support/api")>(),
  createTicket: vi.fn(),
  listTickets: vi.fn(),
  replyToTicket: vi.fn(),
  ticketDetail: vi.fn(),
}));

describe("application routes", () => {
  beforeEach(() => {
    useSessionStore.getState().clear();
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: 1,
      username: "test_user",
      profileComplete: true,
      profile: { id: 1, firstname: "Test", lastname: "User", address: null },
    });
    vi.mocked(requestPhoneCode).mockResolvedValue({
      step: "otp",
      challengeId: "otp-challenge",
      expiresAt: new Date(Date.now() + 180_000).toISOString(),
    });
    vi.mocked(verifyPhoneCode).mockResolvedValue({
      grantId: "otp-grant",
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    vi.mocked(completePhonePassword).mockImplementation(async () => {
      useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    });
  });

  it("opens only the requested conversation form from the sidebar and keeps the combined composer", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const router = createMemoryRouter(routes, { initialEntries: ["/dashboard"] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    const opener = await screen.findByRole("button", { name: "Open BatGram menu" });
    for (const [label, other] of [["Direct message", "New group"], ["New group", "Direct message"], ["New channel", "New group"]]) {
      fireEvent.click(opener);
      const menu = screen.getByRole("dialog", { name: "BatGram menu" });
      fireEvent.click(within(menu).getByRole("button", { name: label }));
      const dialog = await screen.findByRole("dialog", { name: label });
      expect(within(dialog).queryByRole("button", { name: other })).toBeNull();
      expect(within(dialog).queryByLabelText("Conversation type")).toBeNull();
      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Start new chat" }));
    const combined = screen.getByRole("dialog", { name: "New conversation" });
    expect(within(combined).getByRole("button", { name: "Direct message" })).toBeTruthy();
    expect(within(combined).getByRole("button", { name: "New group" })).toBeTruthy();
    expect(within(combined).getByRole("button", { name: "New channel" })).toBeTruthy();
  });

  it("previews a signed-in channel invite and opens the room after explicit join", async () => {
    const code = "c478c1dd-2d97-4ed8-91ec-c8f5a67ac098";
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    vi.mocked(getChannelInvite).mockResolvedValue({ name: "Updates", description: "Announcements", subscribers: 2 });
    vi.mocked(joinChannel).mockResolvedValue({ id: 8 });
    vi.mocked(getHistory).mockResolvedValue({
      chat: { id: 8, isGroup: true, channelVisibility: "PUBLIC", name: "Updates", participants: [], createdAt: "" },
      users: [], messages: [], unreadIds: [], nextPage: null,
    });
    const router = createMemoryRouter(routes, { initialEntries: [`/dashboard/channels/join/${code}`] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    const button = await screen.findByRole("button", { name: "Join channel" });
    expect(getCurrentUser).toHaveBeenCalled();
    expect(getChannelInvite).toHaveBeenCalledWith(code, expect.any(AbortSignal));
    expect(joinChannel).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard/websocket/8"));
    expect(joinChannel).toHaveBeenCalledWith(code);
  });

  it("opens tickets from the sidebar, creates a typed ticket and follows up with just an image", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const ticket = { id: 21, subject: "Bug report", status: "review", createdAt: "2026-12-04T00:00:00Z" } as const;
    vi.mocked(listTickets).mockResolvedValue({ data: [], total: 0 });
    vi.mocked(createTicket).mockResolvedValue({ id: 21 });
    vi.mocked(ticketDetail).mockResolvedValue({
      ...ticket, messages: [{
        id: 1, description: "The inbox does not open", fromStaff: false, createdAt: ticket.createdAt, image: null,
      }],
    });
    vi.mocked(replyToTicket).mockResolvedValue({ id: 2 });
    const router = createMemoryRouter(routes, { initialEntries: ["/dashboard"] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    fireEvent.click(await screen.findByRole("button", { name: "Open BatGram menu" }));
    fireEvent.click(screen.getByRole("link", { name: "Tickets" }));
    const submit = await screen.findByRole("button", { name: "Submit ticket" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const subject = screen.getByRole("combobox", { name: "Subject" });
    fireEvent.click(subject);
    fireEvent.click(screen.getByRole("option", { name: "Site issue" }));
    fireEvent.click(subject);
    const selected = screen.getByRole("option", { name: "Site issue", selected: true });
    expect(selected.querySelector(".lucide-check")).toBeTruthy();
    expect(subject.getAttribute("aria-activedescendant")).toBe(selected.id);
    fireEvent.keyDown(subject, { key: "ArrowDown" });
    fireEvent.keyDown(subject, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(subject.textContent).toBe("Site issue");
    fireEvent.keyDown(subject, { key: "ArrowDown" });
    fireEvent.keyDown(subject, { key: "ArrowDown" });
    fireEvent.keyDown(subject, { key: "Enter" });
    expect(subject.textContent).toBe("Bug report");
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "The inbox does not open" } });
    fireEvent.click(submit);
    expect(await screen.findByText("In review")).toBeTruthy();
    expect(createTicket).toHaveBeenCalledWith("BUG", "The inbox does not open", undefined);
    expect(screen.queryByLabelText("Subject")).toBeNull();
    const photo = new File(["photo"], "screen.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Choose a ticket image"), { target: { files: [photo] } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(replyToTicket).toHaveBeenCalledWith(21, "", photo));
  });
  it("renders the migrated landing page independently of Next", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });
    render(
      <Providers>
        <RouterProvider router={router} />
      </Providers>,
    );
    expect(await screen.findByText("Chat smarter.")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Start Chatting Free" }),
    ).toBeTruthy();
  });
  it.each(["Sign in", "Start Chatting Free"])("opens phone sign-in from %s", async (label) => {
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    fireEvent.click(await screen.findByRole("link", { name: label }));
    expect(await screen.findByLabelText("Phone number")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/login");
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("redirects the old password URL to phone sign-in", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/login/password"] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    expect(await screen.findByLabelText("Phone number")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/login");
  });

  it("returns to a protected deep link after signing in and validating the session", async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ["/dashboard/profile"],
    });
    render(
      <Providers>
        <RouterProvider router={router} />
      </Providers>,
    );
    const phone = "09120001237";
    fireEvent.change(await screen.findByLabelText("Phone number"), { target: { value: phone } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(requestPhoneCode).toHaveBeenCalledWith(phone, "login");
    fireEvent.change(await screen.findByLabelText("Verification code"), { target: { value: "012345" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    const newPassword = await screen.findByLabelText("New password");
    expect(router.state.location.pathname).toBe("/login/new-password");
    fireEvent.change(newPassword, { target: { value: "long-password" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "long-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Save password" }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/dashboard/profile"),
    );
    expect(await screen.findByText("Update your profile")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Devices" }).getAttribute("href")).toBe("/dashboard/profile/devices");
    expect(verifyPhoneCode).toHaveBeenCalledWith(phone, "otp-challenge", "012345");
    expect(completePhonePassword).toHaveBeenCalledWith("otp-grant", "long-password", "long-password");
    expect(getCurrentUser).toHaveBeenCalled();
  });

  it("continues an existing phone challenge at its original expiry", async () => {
    vi.mocked(requestPhoneCode).mockImplementationOnce(async () => ({
      step: "otp", challengeId: "existing-challenge", expiresAt: new Date(Date.now() + 80_000).toISOString(),
    }));
    const router = createMemoryRouter(routes, { initialEntries: ["/login"] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    fireEvent.change(await screen.findByLabelText("Phone number"), { target: { value: "09120001237" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByLabelText("Verification code")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/login/verify");
    expect(screen.getByRole("button", { name: /Request again in 1:(19|20)/ })).toBeTruthy();
  });

  it("resumes password recovery after reloading the verification and password pages", async () => {
    vi.mocked(requestPhoneCode).mockResolvedValueOnce({ step: "password" });
    const mount = (path: string) => {
      const router = createMemoryRouter(routes, { initialEntries: [path] });
      return { router, ...render(<Providers><RouterProvider router={router} /></Providers>) };
    };
    const number = mount("/login");
    fireEvent.change(await screen.findByLabelText("Phone number"), { target: { value: "09120001237" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByLabelText("Password");
    expect(number.router.state.location.pathname).toBe("/login/password");
    fireEvent.click(screen.getByRole("link", { name: "Forgot password?" }));
    await screen.findByRole("heading", { name: "Forgot password?" });
    fireEvent.click(screen.getByRole("button", { name: "Request recovery code" }));
    await screen.findByLabelText("Verification code");
    number.unmount();
    const verification = mount("/login/verify");
    fireEvent.change(await screen.findByLabelText("Verification code"), { target: { value: "012345" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await screen.findByRole("heading", { name: "Reset your password" });
    verification.unmount();

    mount("/login/new-password");
    expect(await screen.findByLabelText("New password")).toBeTruthy();
    expect((screen.getByLabelText("Confirm password") as HTMLInputElement).value).toBe("");
  });

  it("changes the password from the protected settings page", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    vi.mocked(changePassword).mockResolvedValue(undefined);
    const router = createMemoryRouter(routes, { initialEntries: ["/settings"] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    fireEvent.click(await screen.findByRole("link", { name: "Change password" }));
    const current = await screen.findByLabelText("Current password");
    expect(router.state.location.pathname).toBe("/dashboard/settings/change-password");
    fireEvent.change(current, { target: { value: "old-password" } });
    const newPassword = screen.getByLabelText("New password", { exact: true });
    expect(screen.getAllByRole("button", { name: "Show password" })).toHaveLength(3);
    expect(current.getAttribute("type")).toBe("password");
    fireEvent.click(screen.getAllByRole("button", { name: "Show password" })[0]);
    expect(current.getAttribute("type")).toBe("text");
    expect(newPassword.getAttribute("type")).toBe("password");
    expect(changePassword).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(current.getAttribute("type")).toBe("password");
    expect((current as HTMLInputElement).value).toBe("old-password");
    fireEvent.change(newPassword, { target: { value: "changed-password" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "changed-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("Password changed.")).toBeTruthy();
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: "old-password", password: "changed-password", confirmPassword: "changed-password",
    });
    expect(screen.getByRole("link", { name: "Back to settings" })).toBeTruthy();
  });

  it("returns from the profile editor to the same profile entry with browser Back, the header, and Save", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const router = createMemoryRouter(routes, { initialEntries: ["/dashboard"] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    fireEvent.click(await screen.findByRole("button", { name: "Open BatGram menu" }));
    fireEvent.click(screen.getByRole("link", { name: "My profile" }));
    const editorPath = "/dashboard/profile/complete-profile";
    const edit = await screen.findByRole("link", { name: "Edit profile details" });
    const profileEntry = router.state.location.key;
    expect(edit.getAttribute("href")).toBe(editorPath);
    fireEvent.click(edit);
    expect(router.state.location.pathname).toBe(editorPath);
    expect(await screen.findByRole("heading", { name: "Edit profile details" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open BatGram menu" })).toBeNull();
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe("/dashboard/profile");
    expect(router.state.location.key).toBe(profileEntry);

    fireEvent.click(await screen.findByRole("link", { name: "Edit profile details" }));
    fireEvent.click(await screen.findByRole("link", { name: "Back to profile" }));
    expect(router.state.location.key).toBe(profileEntry);

    const updatedUser = {
      id: 1,
      username: "updated_user",
      profileComplete: true,
      profile: { id: 1, firstname: "Test", lastname: "User", address: null },
    };
    const save = vi.spyOn(api, "put").mockResolvedValue({ data: { data: updatedUser } });
    try {
      fireEvent.click(await screen.findByRole("link", { name: "Edit profile details" }));
      fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "updated_user" } });
      fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
      expect(await screen.findByText("@updated_user")).toBeTruthy();
      expect(router.state.location.key).toBe(profileEntry);
    } finally {
      save.mockRestore();
    }

    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe("/dashboard");
  });

  it("redirects the old profile editor URL and provides a parent link for direct visits", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const router = createMemoryRouter(routes, { initialEntries: ["/dashboard/complete-profile"] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    const back = await screen.findByRole("link", { name: "Back to profile" });
    expect(router.state.location.pathname).toBe("/dashboard/profile/complete-profile");
    fireEvent.click(back);
    expect(router.state.location.pathname).toBe("/dashboard/profile");
  });

  it("requires profile completion before opening a protected link", async () => {
    const unfinished = { id: 1, profileComplete: false, username: null, profile: null };
    vi.mocked(getCurrentUser).mockResolvedValueOnce(unfinished);
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const save = vi.spyOn(api, "put").mockRejectedValueOnce(new Error("This username is already taken."))
      .mockResolvedValueOnce({ data: { data: {
        ...unfinished, profileComplete: true, username: "sara_123",
        profile: { id: 1, firstname: "Sara", lastname: "Ahmadi", address: null },
      } } });
    try {
      const router = createMemoryRouter(routes, { initialEntries: ["/dashboard/settings"] });
      render(<Providers><RouterProvider router={router} /></Providers>);
      await screen.findByRole("heading", { name: "Complete your profile" });
      expect(router.state.location.pathname).toBe("/dashboard/profile/complete-profile");
      expect(screen.queryByRole("link", { name: "Back to profile" })).toBeNull();
      fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Sara" } });
      fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Ahmadi" } });
      fireEvent.change(screen.getByLabelText("Username"), { target: { value: "sara_123" } });
      fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
      expect((await screen.findByRole("alert")).textContent).toBe("This username is already taken.");
      expect(router.state.location.pathname).toBe("/dashboard/profile/complete-profile");
      fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/dashboard/settings"));
      expect(save).toHaveBeenLastCalledWith("auth/profile/details", {
        firstname: "Sara", lastname: "Ahmadi", username: "sara_123", birthDate: null, bio: null,
      }, { _sessionIdentity: "test-session" });
    } finally {
      save.mockRestore();
    }
  });

  it("previews last-seen privacy and saves the selection with Update", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const put = vi.spyOn(api, "put").mockResolvedValue({
      data: { data: { firstname: "Test", lastname: "User", showLastSeen: false } },
    });
    try {
      const router = createMemoryRouter(routes, { initialEntries: ["/dashboard/profile"] });
      render(<Providers><RouterProvider router={router} /></Providers>);
      const toggle = await screen.findByRole("switch", { name: "Show my last seen" });
      expect(screen.getByText(/when both of you enable this setting/)).toBeTruthy();
      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-checked")).toBe("false");
      expect(screen.getByText(/Your online status and last seen are hidden both ways/)).toBeTruthy();
      expect(screen.getByText(/Save with Update/)).toBeTruthy();
      expect(put).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Update" }));
      await waitFor(() => expect(put).toHaveBeenCalledWith(
        "auth/update-profile",
        { firstname: "Test", lastname: "User", showLastSeen: false },
      ));
      await waitFor(() => expect(screen.queryByText(/Save with Update/)).toBeNull());
      expect(toggle.getAttribute("aria-checked")).toBe("false");
    } finally {
      put.mockRestore();
    }
  });

  it("opens settings separately and signs out from the profile", async () => {
    vi.mocked(getSocket).mockClear();
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    vi.mocked(revokeSession).mockImplementation(async () => {
      useSessionStore.getState().clear();
    });
    const router = createMemoryRouter(routes, {
      initialEntries: ["/dashboard/profile#settings"],
    });
    render(
      <Providers>
        <RouterProvider router={router} />
      </Providers>,
    );

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/dashboard/settings");
    expect(screen.getByRole("button", { name: "Dark" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Logout" })).toBeNull();

    expect(screen.queryByRole("button", { name: "Open BatGram menu" })).toBeNull();
    await act(() => router.navigate("/dashboard/profile"));
    const logout = await screen.findByRole("button", { name: "Logout" });
    expect(screen.queryByRole("button", { name: "Open BatGram menu" })).toBeNull();
    fireEvent.click(logout);
    expect(getSocket).not.toHaveBeenCalled();
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(clearNotificationSession).toHaveBeenCalled();
    expect(revokeSession).toHaveBeenCalledWith("test-session");
  });

  it.each([
    ["/dashboard/calls", "Calls", "Back to chats", "/dashboard"],
    ["/dashboard/settings/storage", "Account storage", "Back to settings", "/dashboard/settings"],
    ["/dashboard/settings/subscriptions", "Available plans", "Back to storage", "/dashboard/settings/storage"],
    ["/dashboard/tickets", "My tickets", "Back to chats", "/dashboard"],
  ])("opens %s with Back and without the menu or a socket", async (path, title, backLabel, parent) => {
    vi.mocked(getSocket).mockClear();
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    render(<Providers><RouterProvider router={router} /></Providers>);
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(screen.getByRole("link", { name: backLabel }).getAttribute("href")).toBe(parent);
    expect(screen.queryByRole("button", { name: "Open BatGram menu" })).toBeNull();
    expect(getSocket).not.toHaveBeenCalled();
  });

  it("keeps Chats as the history root when returning from Tickets and Calls", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    vi.mocked(listTickets).mockResolvedValue({ data: [], total: 0 });
    const router = createMemoryRouter(routes, {
      initialEntries: ["/", "/dashboard/websocket/3", "/dashboard"],
    });
    render(<Providers><RouterProvider router={router} /></Providers>);
    const inboxKey = router.state.location.key;
    const open = async (label: string, pathname: string) => {
      fireEvent.click(await screen.findByRole("button", { name: "Open BatGram menu" }));
      const menu = screen.getByRole("dialog", { name: "BatGram menu" });
      fireEvent.click(within(menu).getByRole("link", { name: label }));
      expect(router.state.location.pathname).toBe(pathname);
    };

    await open("Tickets", "/dashboard/tickets");
    await act(() => router.navigate(-1));
    expect(router.state.location.key).toBe(inboxKey);

    await open("Calls", "/dashboard/calls");
    fireEvent.click(await screen.findByRole("link", { name: "Back to chats" }));
    expect(router.state.location.key).toBe(inboxKey);
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe("/dashboard");
    expect(router.state.location.key).toBe(inboxKey);
    await act(() => router.navigate(-1));
    expect(router.state.location.key).toBe(inboxKey);
    expect(screen.queryByRole("link", { name: "Back to chats" })).toBeNull();
  });

  it("uses the logical parent for a directly opened settings detail", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const router = createMemoryRouter(routes, { initialEntries: ["/dashboard/settings/subscriptions"] });
    render(<Providers><RouterProvider router={router} /></Providers>);

    fireEvent.click(await screen.findByRole("link", { name: "Back to storage" }));
    expect(router.state.location.pathname).toBe("/dashboard/settings/storage");
    fireEvent.click(await screen.findByRole("link", { name: "Back to settings" }));
    expect(router.state.location.pathname).toBe("/dashboard/settings");
    fireEvent.click(await screen.findByRole("link", { name: "Back to chats" }));
    expect(router.state.location.pathname).toBe("/dashboard");
  });

  it.each([
    { isGroup: false, savedOwnerId: null, title: "peer_handle", info: "View profile", call: true },
    { isGroup: true, savedOwnerId: null, title: "Project group", info: "View group info", call: false },
    { isGroup: false, savedOwnerId: 1, title: "Saved Messages", info: "View saved messages", call: false },
  ])("shows the correct chat controls for $title", async ({ isGroup, savedOwnerId, title, info, call }) => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    const participants = [{
      id: 2,
      chatId: 3,
      userId: 2,
      user: { id: 2, username: "peer_handle", profile: null },
    }];
    vi.mocked(getHistory).mockResolvedValue({
      chat: { id: 3, isGroup, savedOwnerId, name: "Project group", createdAt: "2026-12-04T00:00:00Z", participants },
      messages: [],
      unreadIds: [],
      users: participants,
      nextPage: null,
    });
    vi.mocked(getPinnedMessages).mockResolvedValue([]);
    const router = createMemoryRouter(routes, { initialEntries: ["/dashboard/websocket/3"] });
    render(<Providers><RouterProvider router={router} /></Providers>);

    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
    expect(await screen.findByRole("log", { name: "Messages" })).toBeTruthy();
    expect(!!screen.queryByRole("button", { name: "Start a call" })).toBe(call);
    fireEvent.click(screen.getByRole("button", { name: "Chat actions" }));
    expect(await screen.findByRole("button", { name: info })).toBeTruthy();
    expect(!!screen.queryByRole("button", { name: "Delete chat" })).toBe(savedOwnerId === null);
  });

  it("uses Escape to dismiss chat controls first, then close the conversation and keep its draft", async () => {
    useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
    vi.mocked(getHistory).mockResolvedValue({
      chat: { id: 3, isGroup: false, createdAt: "2026-12-04T00:00:00Z", participants: [] },
      messages: [],
      unreadIds: [],
      users: [],
      nextPage: null,
    });
    vi.mocked(getPinnedMessages).mockResolvedValue([
      { id: 1, content: "A pinned message", createdAt: "2026-12-04T00:00:00Z" },
    ]);
    const router = createMemoryRouter(routes, {
      initialEntries: ["/dashboard/websocket/3"],
    });
    render(
      <Providers>
        <RouterProvider router={router} />
      </Providers>,
    );

    const composer = await screen.findByPlaceholderText("Write your message…");
    fireEvent.change(composer, { target: { value: "Unsent draft" } });
    fireEvent.click(await screen.findByRole("button", { name: "View all pinned messages" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Back to conversation" }), { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Back to conversation" })).toBeNull();
    expect(router.state.location.pathname).toBe("/dashboard/websocket/3");

    fireEvent.click(screen.getByRole("button", { name: "Attach to message" }));
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Attachments" }), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Attachments" })).toBeNull();
    expect(router.state.location.pathname).toBe("/dashboard/websocket/3");

    fireEvent.keyDown(composer, { key: "Escape", repeat: true });
    fireEvent.keyDown(composer, { key: "Escape", isComposing: true });
    expect(router.state.location.pathname).toBe("/dashboard/websocket/3");
    fireEvent.keyDown(composer, { key: "Escape" });
    expect(await screen.findByText("Select a chat to start messaging")).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Chat inbox" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/dashboard");
    expect(sessionStorage.getItem("beam-draft:1:3")).toBe("Unsent draft");
  });

  it("dismisses the mobile menu on a left swipe while preserving vertical scrolling", async () => {
    vi.stubGlobal("innerWidth", 390);
    try {
      useSessionStore.getState().setTokens({ accessToken: "access", sessionId: "test-session" });
      const router = createMemoryRouter(routes, { initialEntries: ["/dashboard"] });
      render(
        <Providers>
          <RouterProvider router={router} />
        </Providers>,
      );
      fireEvent.click(await screen.findByRole("button", { name: "Open BatGram menu" }));
      const menu = screen.getByRole("dialog", { name: "BatGram menu" });
      const settings = within(menu).getByRole("link", { name: "Settings" });
      function touch(target: Element, type: string, x: number, y: number) {
        fireEvent(target, Object.assign(new MouseEvent(type, {
          bubbles: true,
          clientX: x,
          clientY: y,
        }), { pointerType: "touch", pointerId: 1, isPrimary: true }));
      }

      touch(settings, "pointerdown", 225, 300);
      touch(settings, "pointermove", 205, 385);
      touch(settings, "pointerup", 205, 385);
      expect(menu.getAttribute("data-state")).toBe("open");

      touch(settings, "pointerdown", 225, 300);
      touch(settings, "pointermove", 200, 300);
      expect(menu.style.translate).toBe("max(-100%, -25px)");
      touch(settings, "pointerup", 200, 300);
      expect(menu.getAttribute("data-state")).toBe("open");

      touch(settings, "pointerdown", 225, 300);
      touch(settings, "pointermove", 140, 300);
      touch(settings, "pointerup", 140, 300);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(router.state.location.pathname).toBe("/dashboard");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
