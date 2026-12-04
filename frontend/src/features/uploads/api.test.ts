import { describe, expect, it } from "vitest";
import { validateUpload, type UploadPolicy } from "./api";
const policy: UploadPolicy = {
  audioMimeTypes: ["audio/webm", "audio/mp4"],
  imageMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  videoMimeTypes: ["video/mp4", "video/webm", "video/quicktime"],
};
function file(type: string, bytes: number) {
  return new File([new Uint8Array(bytes)], "file", { type });
}
describe("upload validation using the server policy", () => {
  it("allows video only in chats", () => {
    expect(() => validateUpload(file("video/mp4", 20), policy)).not.toThrow();
    expect(() => validateUpload(file("video/mp4", 20), policy, true)).toThrow(
      "JPEG",
    );
  });
  it("uses format validation without separate media size limits", () => {
    expect(() => validateUpload(file("image/png", 6 * 1024 * 1024), policy, true)).not.toThrow();
    expect(() => validateUpload(file("video/webm", 1024), policy)).not.toThrow();
  });
  it("accepts voice audio in chats and rejects audio avatars", () => {
    expect(() =>
      validateUpload(file("audio/webm;codecs=opus", 10), policy),
    ).not.toThrow();
    expect(() => validateUpload(file("audio/mp4", 10), policy, true)).toThrow(
      "JPEG",
    );

  });
  it("rejects empty files and executable image formats", () => {
    expect(() => validateUpload(file("image/jpeg", 0), policy)).toThrow();
    expect(() => validateUpload(file("image/svg+xml", 3), policy)).toThrow();
  });
});
