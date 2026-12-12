import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { uploadFile } from "@/features/uploads/api";
import { AvatarEditor } from "./AvatarEditor";

vi.mock("@/features/uploads/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/uploads/api")>()),
  uploadFile: vi.fn(),
  useUploadPolicy: () => ({ data: { imageMimeTypes: ["image/jpeg"] } }),
}));

const source = new File(["original"], "photo.jpg", { type: "image/jpeg" });
const cropBytes = new Blob(["square crop"], { type: "image/webp" });
const drawImage = vi.fn();

beforeEach(() => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => callback(cropBytes));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function choosePhoto() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AvatarEditor userId={1} />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("Choose profile photo"), { target: { files: [source] } });
  const modal = screen.getByRole("dialog", { name: "Crop profile photo" });
  const preview = modal.querySelector("img")!;
  Object.defineProperties(preview, {
    naturalWidth: { value: 400 },
    naturalHeight: { value: 600 },
  });
  vi.spyOn(preview, "getBoundingClientRect").mockReturnValue({ width: 200, height: 300 } as DOMRect);
  fireEvent.load(preview);
  return preview;
}

function drag(element: HTMLElement, from: [number, number], to: [number, number]) {
  Object.defineProperty(element, "setPointerCapture", { value: vi.fn() });
  for (const [type, [clientX, clientY]] of [
    ["pointerdown", from], ["pointermove", to], ["pointerup", to],
  ] as const) {
    const event = new MouseEvent(type, { bubbles: true, clientX, clientY, button: 0 });
    Object.defineProperty(event, "pointerId", { value: 7 });
    fireEvent(element, event);
  }
}

it("resizes and moves the crop with pointer input and uploads the selected square on confirmation", async () => {
  vi.mocked(uploadFile).mockResolvedValue({ avatarId: "new-photo" });
  const preview = choosePhoto();

  drag(screen.getByRole("button", { name: "Resize from bottom right" }), [200, 250], [150, 200]);
  drag(screen.getByRole("button", { name: "Move crop" }), [75, 120], [100, 110]);
  expect(uploadFile).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Set Photo" }));
  await waitFor(() => expect(uploadFile).toHaveBeenCalledOnce());
  expect(drawImage).toHaveBeenCalledWith(preview, 50, 80, 300, 300, 0, 0, 300, 300);
  const [route, file] = vi.mocked(uploadFile).mock.calls[0];
  expect(route).toBe("files/avatar");
  expect(file).toMatchObject({ name: "profile-photo.webp", type: "image/webp", size: cropBytes.size });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("discards the crop without uploading when cancelled", async () => {
  choosePhoto();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(uploadFile).not.toHaveBeenCalled();
  expect(drawImage).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:photo");
});
