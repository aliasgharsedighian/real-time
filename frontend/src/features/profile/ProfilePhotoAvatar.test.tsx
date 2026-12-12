import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSessionStore } from "@/features/auth/session-store";
import type { MediaFile } from "@/features/uploads/api";
import { ProfilePhotoAvatar } from "./ProfilePhotoAvatar";
import { deleteProfilePhoto, getProfilePhotos } from "./profile-photos-api";

vi.mock("@/features/uploads/Media", () => ({
  useFileUrl: (id?: string) => ({ url: id ? `blob:${id}` : undefined }),
}));

vi.mock("./profile-photos-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./profile-photos-api")>()),
  deleteProfilePhoto: vi.fn(),
  getProfilePhotos: vi.fn(),
}));

const photos: MediaFile[] = ["latest", "older", "oldest"].map((id) => ({
  id,
  kind: "IMAGE",
  mimeType: "image/webp",
  size: 1024,
  width: 512,
  height: 512,
}));

function openProfile(canDelete: boolean) {
  useSessionStore.getState().setTokens({ sessionId: "profile-test", accessToken: "test" });
  vi.mocked(getProfilePhotos).mockResolvedValue(photos);
  const cache = new QueryClient();
  render(
    <QueryClientProvider client={cache}>
      <ProfilePhotoAvatar userId={1} name="Alex" avatarId="latest" canDelete={canDelete} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "View profile photos" }));
}

afterEach(() => {
  useSessionStore.getState().clear();
  vi.resetAllMocks();
});

it("deletes only the selected profile photo after confirmation and keeps the remaining gallery open", async () => {
  openProfile(true);
  const gallery = await screen.findByRole("dialog", { name: "Photo 1 of 3" });
  fireEvent.click(within(gallery).getByRole("button", { name: "Show photo 2" }));
  const requestDeletion = () => {
    fireEvent.click(within(gallery).getByRole("button", { name: "Photo actions" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete photo" }));
  };
  requestDeletion();
  let confirm = await screen.findByRole("dialog", { name: "Delete profile photo?" });
  expect(deleteProfilePhoto).not.toHaveBeenCalled();
  fireEvent.click(within(confirm).getByRole("button", { name: "Cancel" }));
  expect(deleteProfilePhoto).not.toHaveBeenCalled();
  requestDeletion();
  confirm = await screen.findByRole("dialog", { name: "Delete profile photo?" });
  vi.mocked(getProfilePhotos).mockResolvedValue([photos[0], photos[2]]);
  vi.mocked(deleteProfilePhoto).mockResolvedValue({
    id: 1, firstname: null, lastname: null, address: null, avatarId: "latest",
  });
  fireEvent.click(within(confirm).getByRole("button", { name: "Delete photo" }));
  expect(await screen.findByRole("dialog", { name: "Photo 2 of 2" })).toBe(gallery);
  expect(deleteProfilePhoto).toHaveBeenCalledExactlyOnceWith("older");
  expect(within(gallery).getByRole("link", { name: "Download photo" }).getAttribute("href")).toBe("blob:oldest");
});

it("lets visitors browse photos without a delete menu", async () => {
  openProfile(false);
  const gallery = await screen.findByRole("dialog", { name: "Photo 1 of 3" });
  expect(within(gallery).queryByRole("button", { name: "Photo actions" })).toBeNull();
  fireEvent.click(within(gallery).getByRole("button", { name: "Show photo 3" }));
  expect(within(gallery).getByRole("link", { name: "Download photo" }).getAttribute("href")).toBe("blob:oldest");
});
