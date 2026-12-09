import type { Ref } from "react";
import { DeletedAttachment, isDeletedAttachment } from "@/features/uploads/DeletedAttachment";
import { useFileUrl } from "@/features/uploads/Media";
import type { MediaFile } from "@/features/uploads/api";
import { formatMessageTime } from "@/shared/lib/date";
import { Button } from "@/shared/ui/button";
import type { Message } from "../types";
import { MessageInteraction } from "./MessageActions";
import { ReactionChips } from "./ReactionPicker";
import { activityContent } from "../chat-identity";

interface ActivityProps {
  message: Message;
  day: string;
  prefetch?: Ref<HTMLDivElement>;
  onReact?: (emoji: string) => void;
  channel: boolean;
  ownReaction?: string;
}

export function renderMessageActivity(props: ActivityProps) {
  switch (props.message.kind) {
    case "MEMBER_LEFT":
    case "MEMBER_REMOVED":
    case "MEMBER_ADDED":
    case "GROUP_PHOTO_CHANGED":
    case "GROUP_PHOTO_REMOVED":
      return <GroupActivity {...props} />;
    default:
      return null;
  }
}

function GroupActivity({ message, day, prefetch, onReact, ownReaction, channel }: ActivityProps) {
  const photo = message.kind === "GROUP_PHOTO_CHANGED" ? message.attachments?.[0] : undefined;
  const photoLabel = channel ? "channel photo" : "group photo";
  return (
    <div
      data-message-id={message.id}
      data-message-day={day}
      ref={prefetch}
      className="my-4 flex flex-col items-center gap-2"
      aria-label={channel ? "Channel activity" : "Group activity"}
    >
      <div className="max-w-[90%] rounded-xl border border-border/60 bg-card/80 px-4 py-2 text-center text-xs leading-5 text-muted-foreground">
        <p dir="auto" className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
          {activityContent(message, channel)}
        </p>
        <time dateTime={message.createdAt} className="block text-[10px] opacity-75">
          {formatMessageTime(message.createdAt)}
        </time>
      </div>
      {photo && (
        <MessageInteraction message={message} onReact={onReact} ownReaction={ownReaction}>
          <GroupPhotoActivityImage file={photo} label={photoLabel} />
          <ReactionChips reactions={message.reactions} selected={ownReaction} selecting={false} onPick={onReact} />
        </MessageInteraction>
      )}
    </div>
  );
}

function GroupPhotoActivityImage({ file, label }: { file: MediaFile; label: string }) {
  const photo = useFileUrl(file.expiredAt ? undefined : file.id);
  if (file.expiredAt || isDeletedAttachment(photo.error)) return <DeletedAttachment file={file} />;
  if (photo.isError) {
    return (
      <Button variant="ghost" size="sm" onClick={() => void photo.refetch()}>
        Retry {label}
      </Button>
    );
  }
  if (!photo.url) {
    return (
      <div
        role="status"
        aria-label={`Loading ${label}`}
        className="size-24 animate-pulse rounded-full bg-muted"
      />
    );
  }
  return (
    <img
      src={photo.url}
      alt={`Updated ${label}`}
      draggable={false}
      className="size-24 rounded-full object-cover"
    />
  );
}
