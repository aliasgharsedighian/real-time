import { useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDashboardNavigate } from "@/app/dashboard-navigation";
import {
  Bell,
  BellOff,
  Ban,
  AtSign,
  AlignLeft,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Phone,
  Trash2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogHeader,
} from "@/shared/ui/dialog";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { ProfilePhotoAvatar } from "@/features/profile/ProfilePhotoAvatar";
import { displayName } from "@/shared/lib/types";
import { errorMessage } from "@/shared/lib/api";
import { useSessionStore } from "@/features/auth/session-store";
import { useSession } from "@/features/auth/session-context";
import { CallButton } from "@/features/calls/CallButton";
import { chatKeys, createChat, getUserProfile, muteChat } from "../api";
import { useChatList } from "../hooks/use-chat-list";
import { useBlockedUsers, useBlockUser } from "../hooks/use-blocked-users";
import { ChatStatus } from "./ChatStatus";
import { DeleteConversation } from "./ChatActions";
import { SharedContentSection } from "./SharedContentSection";

const profileAction = "h-auto min-h-16 min-w-0 flex-col gap-1.5 rounded-xl border border-border/60 px-1 py-2 text-xs sm:text-sm [&_svg:not([class*='size-'])]:size-5";

export function UserInfoDialog({
  userId,
  children,
  className,
  label,
  presenceChatId,
  onLeaveForSharedPhoto,
  open: controlledOpen,
  onOpenChange,
}: {
  userId: number;
  children: ReactNode;
  className?: string;
  label?: string;
  presenceChatId?: number;
  onLeaveForSharedPhoto?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  return (
    <>
      <button
        type="button"
        className={
          className ??
          "text-left font-medium text-brand hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        }
        aria-label={label}
        disabled={userId <= 0}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] gap-0 overflow-y-auto rounded-2xl p-0 sm:max-w-md">
          <DialogTitle className="sr-only">User info</DialogTitle>
          <DialogDescription className="sr-only">Profile and shared conversation</DialogDescription>
          {open && (
            <UserInfo
              userId={userId}
              presenceChatId={presenceChatId}
              onClose={() => setOpen(false)}
              onLeaveForSharedPhoto={onLeaveForSharedPhoto}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
function UserInfo({
  userId,
  presenceChatId,
  onClose,
  onLeaveForSharedPhoto,
}: {
  userId: number;
  onClose: () => void;
  presenceChatId?: number;
  onLeaveForSharedPhoto?: () => void;
}) {
  const identity = useSessionStore((s) => s.tokens?.sessionId);
  const { user: ownUser } = useSession();
  const profile = useQuery({
    queryKey: ["user-profile", identity, userId],
    queryFn: ({ signal }) => getUserProfile(userId, signal),
    retry: false,
  });
  const chats = useChatList();
  const direct = chats.data?.find(
    (chat) =>
      !chat.isGroup && chat.participants.some((p) => p.userId === userId),
  );
  const cache = useQueryClient();
  const navigate = useDashboardNavigate();
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<"block" | "delete">();
  const openingConfirmation = useRef(false);
  const moreTrigger = useRef<HTMLButtonElement>(null);
  const cancelBlock = useRef<HTMLButtonElement>(null);
  const blockedUsers = useBlockedUsers(ownUser?.id !== userId);
  const block = useBlockUser();
  const blocked = blockedUsers.data?.some(({ id }) => id === userId) ?? false;
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
  });
  function openConfirmation(kind: "block" | "delete") {
    openingConfirmation.current = true;
    setMoreOpen(false);
    setConfirmation(kind);
  }
  if (profile.isPending)
    return (
      <p role="status" className="p-6">
        Loading profile…
      </p>
    );
  if (profile.isError)
    return (
      <div role="alert" className="p-6 text-sm">
        {errorMessage(profile.error)}
        <Button variant="link" onClick={() => void profile.refetch()}>
          Retry profile
        </Button>
      </div>
    );
  const user = profile.data;
  return (
    <div className="space-y-5 pb-6">
      <div className="flex flex-col items-center gap-2 border-b border-border bg-muted/40 px-4 pb-5 pt-7 sm:px-5">
        <ProfilePhotoAvatar
          userId={userId}
          avatarId={user.profile?.avatarId}
          name={displayName(user)}
          deleted={!!user.deletedAt}
          canDelete={ownUser?.id === userId}
          className="size-24 text-3xl"
        />
        <h2
          dir="auto"
          className="mt-1 max-w-full break-words text-center text-xl font-semibold"
        >
          {displayName(user)}
        </h2>
        {user.deletedAt && <p className="text-xs text-muted-foreground">Last seen a long time ago</p>}
        {!user.deletedAt && (direct || presenceChatId) && (
          <ChatStatus chatId={direct?.id ?? presenceChatId!} peerId={userId} />
        )}
        {ownUser?.id !== userId && (direct || !user.deletedAt) && (
          <div className="mt-3 flex w-full max-w-sm gap-2 [&>*]:flex-1">
            {!user.deletedAt && (
              <Button
                variant="secondary"
                className={profileAction}
                disabled={action.isPending || (blocked && !direct)}
                onClick={() =>
                  action.mutate(async () => {
                    const chat = direct ?? (await createChat([userId]));
                    await cache.invalidateQueries({
                      queryKey: chatKeys.list(identity),
                    });
                    onClose();
                    navigate(`/dashboard/websocket/${chat.id}`);
                  })
                }
              >
                <MessageCircle />
                Message
              </Button>
            )}
            {direct && !user.deletedAt && (
              <>
                <Button
                  variant="secondary"
                  className={profileAction}
                  disabled={action.isPending}
                  onClick={() =>
                    action.mutate(async () => {
                      await muteChat(direct.id, !direct.muted);
                      await cache.invalidateQueries({
                        queryKey: chatKeys.list(identity),
                      });
                    })
                  }
                >
                  {direct.muted ? <Bell /> : <BellOff />}
                  {direct.muted ? "Unmute" : "Mute"}
                </Button>
                <CallButton
                  chatId={direct.id}
                  className={`${profileAction} bg-secondary text-secondary-foreground hover:bg-secondary/80`}
                  showLabel
                />
              </>
            )}
            <Popover open={moreOpen} onOpenChange={setMoreOpen}>
              <PopoverTrigger asChild>
                <Button ref={moreTrigger} variant="secondary" className={profileAction}>
                  <MoreHorizontal />
                  More
                </Button>
              </PopoverTrigger>
              <PopoverContent
                aria-label="Profile actions"
                align="end"
                className="w-48 rounded-xl p-1.5"
                onCloseAutoFocus={(event) => {
                  if (openingConfirmation.current) event.preventDefault();
                  openingConfirmation.current = false;
                }}
              >
                {direct && (
                  <Button
                    variant="ghost"
                    className="min-h-11 w-full justify-start text-destructive"
                    onClick={() => openConfirmation("delete")}
                  >
                    <Trash2 /> Delete chat
                  </Button>
                )}
                {!user.deletedAt && (
                  <Button
                    variant="ghost"
                    className="min-h-11 w-full justify-start"
                    disabled={blockedUsers.isPending || blockedUsers.isError || block.isPending}
                    onClick={() => {
                      if (blocked) {
                        block.mutate({ user, blocked: false }, { onSuccess: () => setMoreOpen(false) });
                      } else {
                        block.reset();
                        openConfirmation("block");
                      }
                    }}
                  >
                    <Ban /> {blocked ? "Unblock user" : "Block user"}
                  </Button>
                )}
                {blockedUsers.isError && !user.deletedAt && (
                  <Button variant="link" onClick={() => void blockedUsers.refetch()}>
                    Retry block status
                  </Button>
                )}
              </PopoverContent>
            </Popover>
          </div>
        )}
        {blocked && <p role="status" className="mt-1 text-center text-xs text-muted-foreground">You blocked this user.</p>}
      </div>
      <dl className="space-y-4 px-6 text-sm">
        {user.phoneNumber && (
          <div className="flex items-start gap-3">
            <Phone className="size-4 text-muted-foreground" />
            <div>
              <dd dir="ltr">{user.phoneNumber}</dd>
              <dt className="mt-1 text-xs text-muted-foreground">Mobile</dt>
            </div>
          </div>
        )}
        {user.username && (
          <div className="flex items-start gap-3">
            <AtSign className="size-4 text-muted-foreground" />
            <div className="min-w-0">
              <dd className="break-all" dir="ltr">@{user.username}</dd>
              <dt className="mt-1 text-xs text-muted-foreground">Username</dt>
            </div>
          </div>
        )}
        {user.profile?.bio && (
          <div className="flex items-start gap-3">
            <AlignLeft className="size-4 text-muted-foreground" />
            <div className="min-w-0">
              <dd className="whitespace-pre-wrap break-words" dir="auto">{user.profile.bio}</dd>
              <dt className="mt-1 text-xs text-muted-foreground">Bio</dt>
            </div>
          </div>
        )}
        {user.profile?.address && (
          <div className="flex items-start gap-3">
            <MapPin className="size-4 text-muted-foreground" />
            <div className="min-w-0">
              <dd dir="auto" className="whitespace-pre-wrap break-words">
                {user.profile.address}
              </dd>
              <dt className="mt-1 text-xs text-muted-foreground">Address</dt>
            </div>
          </div>
        )}
      </dl>
      {(action.isError || (block.isError && block.variables?.blocked === false)) && (
        <p role="alert" className="px-6 text-sm text-destructive">
          {errorMessage(action.error ?? block.error)}
        </p>
      )}
      {direct && (
        <div className="px-3">
          <SharedContentSection
            chatId={direct.id}
            canReply={!user.deletedAt}
            onClose={() => {
              onClose();
              onLeaveForSharedPhoto?.();
            }}
          />
        </div>
      )}
      {direct && confirmation === "delete" && (
        <DeleteConversation
          chat={direct}
          onClose={() => {
            setConfirmation(undefined);
            requestAnimationFrame(() => moreTrigger.current?.focus());
          }}
          onDeleted={onClose}
        />
      )}
      <Dialog
        open={confirmation === "block"}
        onOpenChange={(open) => {
          if (!open && !block.isPending) setConfirmation(undefined);
        }}
      >
        <DialogContent
          showCloseButton={false}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelBlock.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            moreTrigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Block {displayName(user)}?</DialogTitle>
            <DialogDescription>
              Direct messages between you will stop. Their new messages in shared groups
              will be hidden for you, and neither of you will see the other's last seen.
            </DialogDescription>
          </DialogHeader>
          {block.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(block.error)}</p>}
          <DialogFooter>
            <Button ref={cancelBlock} variant="outline" disabled={block.isPending} onClick={() => setConfirmation(undefined)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={block.isPending}
              onClick={() => block.mutate({ user, blocked: true }, { onSuccess: () => setConfirmation(undefined) })}
            >
              {block.isPending ? "Blocking…" : "Block user"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
