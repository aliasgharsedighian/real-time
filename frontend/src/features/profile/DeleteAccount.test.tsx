import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { deleteAccount } from "@/features/auth/api";
import { useSessionStore } from "@/features/auth/session-store";
import { DeleteAccount } from "./DeleteAccount";

vi.mock("@/features/auth/api", () => ({ deleteAccount: vi.fn() }));

it("waits for explicit confirmation and keeps the session when deletion fails", async () => {
  const tokens = { accessToken: "access", refreshToken: "refresh" };
  useSessionStore.getState().setTokens(tokens);
  vi.mocked(deleteAccount)
    .mockRejectedValueOnce(new Error("Try again"))
    .mockResolvedValueOnce(undefined);
  render(<DeleteAccount />);
  fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
  expect(deleteAccount).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Cancel" })).toBe(document.activeElement);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(deleteAccount).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
  fireEvent.click(screen.getByRole("button", { name: "Permanently delete account" }));
  await screen.findByRole("alert");
  expect(useSessionStore.getState().tokens).toEqual(tokens);
  fireEvent.click(screen.getByRole("button", { name: "Permanently delete account" }));
  await waitFor(() => expect(useSessionStore.getState().tokens).toBeNull());
});
