import * as Tabs from "@radix-ui/react-tabs";
import EmojiPicker, { EmojiStyle, Theme } from "emoji-picker-react";
import { Upload, X } from "lucide-react";
import { useTheme } from "@/shared/components/ThemeProvider";
import { chatAnimations, type AnimationKind, type ChatAnimation } from "../chat-animations";
import { ChatAnimationVideo } from "./ChatAnimationVideo";
import { appleEmojiUrl } from "./AppleEmojiText";

const tabs = [
  { value: "emoji", label: "Emoji" },
  { value: "sticker", label: "Stickers" },
  { value: "gif", label: "GIFs" },
] as const;

const animationTabs = [
  { value: "sticker", singular: "sticker", accept: ".tgs,.webm,.webp" },
  { value: "gif", singular: "GIF", accept: ".gif,.mp4,.webm" },
] as const;

export default function ChatEmojiPicker({
  onSelect, onSendAnimation, onUpload, onRemoveSaved, saved, savedError, reloadSaved, animationDisabled,
  published, catalogError, reloadCatalog, onHidePublished,
}: {
  onSelect: (emoji: string) => void;
  onSendAnimation: (id: string) => void;
  onUpload: (file: File, kind: AnimationKind) => void;
  onRemoveSaved: (animation: ChatAnimation) => void;
  saved: ChatAnimation[];
  savedError: boolean;
  reloadSaved: () => void;
  published: ChatAnimation[];
  catalogError: boolean;
  reloadCatalog: () => void;
  onHidePublished: (animation: ChatAnimation) => void;
  animationDisabled: boolean;
}) {
  const { theme } = useTheme();
  const savedIds = new Set(saved.map(({ id }) => id));
  const publishedIds = new Set(published.map(({ id }) => id));
  const animations = [...chatAnimations, ...published, ...saved.filter(({ id }) => !publishedIds.has(id))];
  return (
    <Tabs.Root defaultValue="emoji" className="flex h-[min(26rem,var(--radix-popover-content-available-height,26rem))] flex-col overflow-hidden">
      <Tabs.List aria-label="Chat media" className="grid shrink-0 grid-cols-3 border-b">
        {tabs.map(({ value, label }) => (
          <Tabs.Trigger
            key={value}
            value={value}
            className="border-b-2 border-transparent py-2.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:bg-accent data-[state=active]:border-primary data-[state=active]:text-brand"
          >
            {label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value="emoji" className="min-h-0 flex-1 outline-none">
        <EmojiPicker
          onEmojiClick={(data) => onSelect(data.emoji)}
          theme={theme === "dark" ? Theme.DARK : Theme.LIGHT}
          emojiStyle={EmojiStyle.APPLE}
          getEmojiUrl={appleEmojiUrl}
          width="100%"
          height="100%"
          style={{ border: 0, borderRadius: 0 }}
          previewConfig={{ showPreview: false }}
        />
      </Tabs.Content>
      {animationTabs.map(({ value, singular, accept }) => (
        <Tabs.Content key={value} value={value} className="min-h-0 flex-1 overflow-y-auto p-3 outline-none">
          <label className="mb-3 inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm text-brand hover:bg-accent focus-within:ring-2 focus-within:ring-ring has-disabled:cursor-default has-disabled:opacity-60">
            <Upload className="size-4" aria-hidden />
            Upload {singular}
            <input
              type="file"
              accept={accept}
              disabled={animationDisabled}
              className="sr-only"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) onUpload(file, value);
              }}
            />
          </label>
          {savedError && (
            <button type="button" className="mb-2 block text-sm text-brand underline" onClick={reloadSaved}>
              Retry loading saved {value === "sticker" ? "stickers" : "GIFs"}
            </button>
          )}
          {catalogError && (
            <button type="button" className="mb-2 block text-sm text-brand underline" onClick={reloadCatalog}>
              Retry loading public {value === "sticker" ? "stickers" : "GIFs"}
            </button>
          )}
          <div className={value === "sticker" ? "grid grid-cols-4 gap-2" : "grid grid-cols-2 gap-2"}>
            {animations.filter((animation) => animation.kind === value).map((animation) => {
              const isPublished = publishedIds.has(animation.id);
              return (
                <div className="relative min-w-0" key={animation.id}>
                  <button
                    type="button"
                    aria-label={`Send ${animation.label}`}
                    disabled={animationDisabled}
                    onClick={() => onSendAnimation(animation.id)}
                    className={`block w-full overflow-hidden rounded-lg border border-transparent hover:bg-accent focus-visible:border-ring focus-visible:outline-none disabled:opacity-60 ${value === "sticker" ? "aspect-square" : "aspect-video bg-black"}`}
                  >
                    <ChatAnimationVideo animation={animation} preview />
                  </button>
                  {(isPublished || savedIds.has(animation.id)) && (
                    <button
                      type="button"
                      aria-label={isPublished ? `Hide ${singular} from your picker` : `Remove saved ${singular}`}
                      onClick={() => (isPublished ? onHidePublished : onRemoveSaved)(animation)}
                      className="absolute top-0 right-0 grid size-8 place-items-center rounded-full bg-background/85 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
