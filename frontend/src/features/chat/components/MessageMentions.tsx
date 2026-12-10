import { Fragment, useState, type KeyboardEvent, type RefObject } from "react";
import { PopoverContent } from "@/shared/ui/popover";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { displayName } from "@/shared/lib/types";
import type { Message, Participant } from "../types";
import { UserInfoDialog } from "./UserInfoDialog";
import { AppleEmojiText } from "./AppleEmojiText";

function searchable(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[_\u200c\s-]+/g, " ")
    .trim();
}

export function useMentionPicker(
  members: Participant[] | undefined,
  userId: number | undefined,
  value: string,
  setValue: (value: string) => void,
  input: RefObject<HTMLTextAreaElement | null>,
) {
  const [caret, setCaret] = useState<number>();
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<{ value: string; start: number }>();
  const match = members && caret !== undefined
    ? /(?:^|[^\p{L}\p{M}\p{N}_@])(@([\p{L}\p{M}\p{N}_\u200c \t-]*))$/u.exec(value.slice(0, caret))
    : null;
  const start = match && caret !== undefined ? caret - match[1].length : undefined;
  const query = searchable(match?.[2] ?? "");
  const options = match && members && !(dismissed?.value === value && dismissed.start === start)
    ? members
      .filter(({ userId: memberId, user }) => memberId !== userId && !user.deletedAt && !!user.username)
      .map(({ user }) => ({
        user,
        name: displayName(user),
        token: "@" + user.username,
      }))
      .filter(({ name, token }) =>
        searchable(name).includes(query) || searchable(token.slice(1)).includes(query),
      )
    : [];
  const selected = Math.min(active, options.length - 1);

  function track(element: HTMLTextAreaElement) {
    setCaret(element.selectionStart === element.selectionEnd ? element.selectionStart : undefined);
    setActive(0);
  }

  function choose(token: string) {
    if (start === undefined || caret === undefined) return;
    const rest = value.slice(caret).replace(/^[\p{L}\p{M}\p{N}_\u200c-]*/u, "");
    const addition = token + " ";
    const next = value.slice(0, start) + addition + rest.replace(/^ /, "");
    if (next.length > 10000) return;
    setValue(next);
    setDismissed({ value: next, start });
    setCaret(undefined);
    input.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => input.current?.setSelectionRange(start + addition.length, start + addition.length));
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!options.length || event.nativeEvent.isComposing) return false;
    if (event.key === "Escape") {
      if (start !== undefined) setDismissed({ value, start });
      setCaret(undefined);
      event.stopPropagation();
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const next = (selected + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      setActive(next);
      document.getElementById("mention-option-" + options[next].user.id)?.scrollIntoView?.({ block: "nearest" });
    } else if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
      choose(options[selected].token);
    } else {
      return false;
    }
    event.preventDefault();
    return true;
  }

  return {
    track,
    onKeyDown,
    open: options.length > 0,
    close: () => setCaret(undefined),
    inputProps: options.length
      ? {
          "aria-autocomplete": "list" as const,
          "aria-controls": "mention-options",
          "aria-activedescendant": "mention-option-" + options[selected].user.id,
        }
      : {},
    popup: options.length > 0 && (
      <PopoverContent
        id="mention-options"
        role="listbox"
        aria-label="Group members"
        side="top"
        sideOffset={8}
        align="start"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (event.target === input.current) event.preventDefault();
        }}
        className="max-h-[min(14rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) overflow-y-auto overscroll-contain rounded-xl p-1 shadow-lg"
      >
        {options.map(({ user, name, token }, index) => (
          <button
            key={user.id}
            id={"mention-option-" + user.id}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={index === selected}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(token)}
            className={"flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start hover:bg-accent " +
              (index === selected ? "bg-accent" : "")}
          >
            <IdentityAvatar name={name} avatarId={user.profile?.avatarId} className="size-8" />
            <span className="min-w-0">
              <span dir="auto" className="block truncate text-sm font-medium">{name}</span>
              <span dir="ltr" className="block truncate text-start text-xs text-muted-foreground">{token}</span>
            </span>
          </button>
        ))}
      </PopoverContent>
    ),
  };
}

export function MessageText({
  message,
  currentUserId,
  selecting,
}: {
  message: Message;
  currentUserId?: number;
  selecting: boolean;
}) {
  if (!message.mentions?.length) return <AppleEmojiText text={message.content} />;
  const mentions = new Map(message.mentions.map(({ token, userId }) => [token, userId]));
  const parts = [];
  let start = 0;
  for (const match of message.content.matchAll(/(?<![\p{L}\p{M}\p{N}_@])@(user-[0-9]+|[a-zA-Z0-9_]+)(?![\p{L}\p{M}\p{N}_@])/gu)) {
    const [token] = match;
    const userId = mentions.get(token);
    if (userId === undefined) continue;
    const color = "text-teal-800 dark:text-teal-300";
    const ownMention = userId === currentUserId ? " rounded-sm bg-teal-500/15" : "";
    parts.push(
      <Fragment key={match.index}>
        <AppleEmojiText text={message.content.slice(start, match.index)} />
        {selecting ? (
          <span className={color + ownMention}>{token}</span>
        ) : (
          <UserInfoDialog
            userId={userId}
            presenceChatId={message.chatId}
            label={"View profile of " + token}
            className="inline cursor-pointer rounded-sm text-inherit underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span dir="ltr" className={color + ownMention}>{token}</span>
          </UserInfoDialog>
        )}
      </Fragment>,
    );
    start = match.index + token.length;
  }
  return <>{parts}<AppleEmojiText text={message.content.slice(start)} /></>;
}
