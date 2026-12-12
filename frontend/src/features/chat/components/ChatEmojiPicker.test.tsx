import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { customChatAnimation } from "../chat-animations";
import ChatEmojiPicker from "./ChatEmojiPicker";

vi.mock("./ChatAnimationVideo", () => ({ ChatAnimationVideo: () => null }));

it("offers removal for public and saved animations and keeps built-in files in the picker", () => {
  const publicSticker = customChatAnimation("public-sticker", "sticker");
  const publicGif = customChatAnimation("public-gif", "gif");
  const savedGif = customChatAnimation("saved-gif", "gif");
  const onHidePublished = vi.fn();
  const onRemoveSaved = vi.fn();

  render(<ChatEmojiPicker
    onSelect={vi.fn()} onSendAnimation={vi.fn()} onUpload={vi.fn()}
    onHidePublished={onHidePublished} onRemoveSaved={onRemoveSaved}
    published={[publicSticker, publicGif]} saved={[savedGif, publicGif]}
    catalogError={false} savedError={false} reloadCatalog={vi.fn()} reloadSaved={vi.fn()}
    animationDisabled={false}
  />);

  fireEvent.keyDown(screen.getByRole("tab", { name: "Stickers" }), { key: "Enter" });
  const stickers = within(screen.getByRole("tabpanel", { name: "Stickers" }));
  expect(stickers.getAllByRole("button")).toHaveLength(7);
  expect(stickers.getAllByRole("button", { name: /Send Animated sticker/ })).toHaveLength(5);
  fireEvent.click(stickers.getByRole("button", { name: "Hide sticker from your picker" }));
  expect(onHidePublished).toHaveBeenLastCalledWith(publicSticker);

  fireEvent.keyDown(screen.getByRole("tab", { name: "GIFs" }), { key: "Enter" });
  const gifs = within(screen.getByRole("tabpanel", { name: "GIFs" }));
  expect(gifs.getAllByRole("button")).toHaveLength(5);
  expect(gifs.getByRole("button", { name: "Send Sample GIF" })).toBeTruthy();
  fireEvent.click(gifs.getByRole("button", { name: "Hide GIF from your picker" }));
  expect(onHidePublished).toHaveBeenLastCalledWith(publicGif);
  fireEvent.click(gifs.getByRole("button", { name: "Remove saved GIF" }));
  expect(onRemoveSaved).toHaveBeenCalledWith(savedGif);
});
