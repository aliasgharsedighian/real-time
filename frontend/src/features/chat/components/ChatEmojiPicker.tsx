import * as Tabs from "@radix-ui/react-tabs";
import EmojiPicker, { EmojiStyle, Theme } from "emoji-picker-react";
import { useTheme } from "@/shared/components/ThemeProvider";
import { chatAnimations, type ChatAnimation } from "../chat-animations";
import { ChatAnimationVideo } from "./ChatAnimationVideo";
import { appleEmojiUrl } from "./AppleEmojiText";

const tabs = [
  { value: "emoji", label: "Emoji" },
  { value: "sticker", label: "Stickers" },
  { value: "gif", label: "GIFs" },
] as const;

export default function ChatEmojiPicker({ onSelect, onSendAnimation, animationDisabled }: {
  onSelect: (emoji: string) => void;
  onSendAnimation: (id: ChatAnimation["id"]) => void;
  animationDisabled: boolean;
}) {
  const { theme } = useTheme();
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
      {tabs.slice(1).map(({ value }) => (
        <Tabs.Content key={value} value={value} className="min-h-0 flex-1 overflow-y-auto p-3 outline-none">
          <div className={value === "sticker" ? "grid grid-cols-4 gap-2" : "grid grid-cols-2 gap-2"}>
            {chatAnimations.filter((animation) => animation.kind === value).map((animation) => (
              <button
                type="button"
                key={animation.id}
                aria-label={`Send ${animation.label}`}
                disabled={animationDisabled}
                onClick={() => onSendAnimation(animation.id)}
                className={`overflow-hidden rounded-lg border border-transparent hover:bg-accent focus-visible:border-ring focus-visible:outline-none disabled:opacity-60 ${value === "sticker" ? "aspect-square" : "aspect-video bg-black"}`}
              >
                <ChatAnimationVideo animation={animation} preview />
              </button>
            ))}
          </div>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
