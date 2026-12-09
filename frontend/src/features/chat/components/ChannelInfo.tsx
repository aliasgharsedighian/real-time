import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bell, BellOff, Copy, LogOut, MoreHorizontal, Settings2, Shield, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { useDashboardNavigate } from "@/app/dashboard-navigation";
import { useSession } from "@/features/auth/session-context";
import { useSessionStore } from "@/features/auth/session-store";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { errorMessage } from "@/shared/lib/api";
import { displayName, type User } from "@/shared/lib/types";
import { Button } from "@/shared/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { addGroupMembers, chatKeys, muteChat, removeGroupMember, transferGroupOwner } from "../api";
import { saveChannel, setChannelAdmin } from "../channel-api";
import { canPublish, subscriberCount } from "../chat-identity";
import { useChatList } from "../hooks/use-chat-list";
import type { ChatDetails, Participant } from "../types";
import { ChannelSettingsForm } from "./ChannelSettingsForm";
import { ContactPicker } from "./ContactPicker";
import { GroupPhotoEditor } from "./GroupPhotoEditor";
import { SharedContentSection } from "./SharedContentSection";
import { UserInfoDialog } from "./UserInfoDialog";

type ChannelView = "info" | "subscribers" | "admins" | "add" | "manage";
type MemberAction = { label: string; description: string; run: () => Promise<unknown>; destructive?: boolean };

export function ChannelInfo({ chat, onClose }: { chat: ChatDetails; onClose: () => void }) {
  const [requestedView, setView] = useState<ChannelView>("info");
  const [addFrom, setAddFrom] = useState<ChannelView>("info");
  const [selected, setSelected] = useState<User[]>([]);
  const [confirmation, setConfirmation] = useState<MemberAction>();
  const { user } = useSession();
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const navigate = useDashboardNavigate();
  const cache = useQueryClient();
  const inbox = useChatList();
  const muted = inbox.data?.find(({ id }) => id === chat.id)?.muted;
  const role = chat.participants.find(({ userId }) => userId === user?.id)?.role;
  const owner = role === "OWNER";
  const manager = canPublish(chat, role);
  const view = manager ? requestedView : "info";
  const count = subscriberCount(chat.subscriberCount ?? chat.participants.length);
  const admins = chat.participants.filter(({ role }) => role === "OWNER" || role === "ADMIN");
  const invite = chat.inviteCode && chat.channelVisibility === "PUBLIC"
    ? new URL(`/dashboard/channels/join/${chat.inviteCode}`, window.location.origin).href
    : undefined;
  const mutation = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: chatKeys.history(identity, chat.id) }),
        cache.invalidateQueries({ queryKey: chatKeys.list(identity) }),
      ]);
      setConfirmation(undefined);
      setSelected([]);
      if (view === "add") setView(addFrom);
      if (view === "manage") setView("info");
    },
  });
  const pending = mutation.isPending;
  const titles = { info: "Channel info", subscribers: "Subscribers", admins: "Administrators", add: "Add subscribers", manage: "Manage channel" };
  function show(next: ChannelView) {
    mutation.reset();
    setConfirmation(undefined);
    setSelected([]);
    setView(next);
  }
  function openAdd() {
    setAddFrom(view);
    show("add");
  }
  function actionsFor(member: Participant): MemberAction[] {
    if (member.userId === user?.id || member.role === "OWNER") return [];
    const name = displayName(member.user);
    const actions: MemberAction[] = [];
    if (owner) {
      const promote = member.role !== "ADMIN";
      actions.push({
        label: promote ? "Promote to admin" : "Remove admin role",
        description: promote ? `Let ${name} publish posts and manage subscribers?` : `Make ${name} a read-only subscriber?`,
        run: () => setChannelAdmin(chat.id, member.userId, promote),
      }, {
        label: "Transfer ownership",
        description: `Make ${name} the channel owner? You’ll become an admin.`,
        run: () => transferGroupOwner(chat.id, member.userId),
      });
    }
    if (owner || (manager && member.role !== "ADMIN")) actions.push({
      label: "Remove",
      description: `Remove ${name} from the channel?`,
      run: () => removeGroupMember(chat.id, member.userId),
      destructive: true,
    });
    return actions;
  }

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-2">
          {view !== "info" && <Button variant="ghost" size="icon" aria-label="Back to channel details"
            disabled={pending} onClick={() => show(view === "add" ? addFrom : "info")}><ArrowLeft /></Button>}
          <DialogTitle>{titles[view]}</DialogTitle>
        </div>
        <DialogDescription className="sr-only">{chat.name} · {count}</DialogDescription>
      </DialogHeader>
      {view === "info" && (
        <>
          <div className="space-y-2 rounded-2xl bg-muted/40 p-5 text-center">
            <GroupPhotoEditor chat={chat} canEdit={owner} />
            <h2 className="break-words text-xl font-semibold" dir="auto">{chat.name}</h2>
            <p className="text-sm text-muted-foreground">
              {count} · {chat.channelVisibility === "PUBLIC" ? "Public channel" : "Private channel"}
            </p>
            <div className="flex justify-center gap-2 pt-2">
              <Button variant="secondary" disabled={pending || muted === undefined}
                onClick={() => mutation.mutate(() => muteChat(chat.id, !muted))}>
                {muted ? <Bell /> : <BellOff />}{muted ? "Unmute" : "Mute"}
              </Button>
              {owner && <Button variant="secondary" onClick={() => show("manage")}><Settings2 />Manage</Button>}
            </div>
          </div>
          {chat.description && <p className="whitespace-pre-wrap break-words text-sm" dir="auto">{chat.description}</p>}
          {invite && (
            <div className="flex gap-2">
              <Input aria-label="Channel invite link" readOnly value={invite} onFocus={(event) => event.target.select()} />
              <Button variant="outline" aria-label="Copy invite link" onClick={() => {
                void (async () => {
                  try {
                    await navigator.clipboard.writeText(invite);
                    toast.success("Invite link copied");
                  } catch {
                    toast.error("Select the invite link to copy it.");
                  }
                })();
              }}><Copy /></Button>
            </div>
          )}
          <SharedContentSection chatId={chat.id} onClose={onClose} />
          {manager && <div className="space-y-1 border-y py-2">
            <div className="flex items-center gap-1">
              <Button variant="ghost" className="min-h-11 flex-1 justify-start" onClick={() => show("subscribers")}>
                <Users />{count}
              </Button>
              <Button variant="ghost" size="icon" className="size-11" aria-label="Add subscribers" onClick={openAdd}><UserPlus /></Button>
            </div>
            <Button variant="ghost" className="min-h-11 w-full justify-start" onClick={() => show("admins")}>
              <Shield />{admins.length} {admins.length === 1 ? "administrator" : "administrators"}
            </Button>
          </div>}
          {!owner && user && (
            <Button variant="ghost" className="justify-start text-destructive" onClick={() => {
              show("info");
              setConfirmation({
                label: "Leave channel",
                description: `Leave ${chat.name}?`,
                destructive: true,
                run: async () => {
                  await removeGroupMember(chat.id, user.id);
                  onClose();
                  navigate("/dashboard");
                },
              });
            }}><LogOut />Leave channel</Button>
          )}
        </>
      )}
      {view === "manage" && owner && (
        <ChannelSettingsForm initial={{
          name: chat.name ?? "",
          description: chat.description ?? "",
          visibility: chat.channelVisibility ?? "PRIVATE",
        }} pending={pending} submitLabel="Save changes"
        onSubmit={(settings) => mutation.mutate(() => saveChannel(settings, chat.id))} />
      )}
      {view === "add" && manager && (
        <>
          <ContactPicker selected={selected} onChange={setSelected} disabled={pending} limit={99}
            excluded={chat.participants.map(({ userId }) => userId)} />
          <Button disabled={!selected.length || pending} onClick={() => mutation.mutate(() =>
            addGroupMembers(chat.id, selected.map(({ id }) => id))
          )}>{pending ? "Adding…" : "Add subscribers"}</Button>
        </>
      )}
      {(view === "subscribers" || view === "admins") && (
        <>
          {view === "subscribers" && manager && <Button variant="outline" onClick={openAdd}><UserPlus />Add subscribers</Button>}
          <ul className="max-h-[55dvh] divide-y overflow-y-auto">
            {(view === "admins" ? admins : chat.participants).map((member) => (
              <ChannelMemberRow key={member.id} member={member} actions={actionsFor(member)}
                onAction={setConfirmation} onClose={onClose} />
            ))}
          </ul>
        </>
      )}
      {confirmation && requestedView === view && (
        <div className="space-y-3 rounded-xl border bg-muted/60 p-4">
          <p className="text-sm">{confirmation.description}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={pending} onClick={() => setConfirmation(undefined)}>Cancel</Button>
            <Button variant={confirmation.destructive ? "destructive" : "default"} disabled={pending}
              onClick={() => mutation.mutate(confirmation.run)}>{pending ? "Updating…" : confirmation.label}</Button>
          </div>
        </div>
      )}
      {mutation.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(mutation.error)}</p>}
    </>
  );
}

function ChannelMemberRow({ member, actions, onAction, onClose }: {
  member: Participant;
  actions: MemberAction[];
  onAction: (action: MemberAction) => void;
  onClose: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [profile, setProfile] = useState(false);
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }
  useEffect(() => cancelPress, []);
  const name = displayName(member.user);
  return (
    <li className="flex min-h-14 items-center gap-2 px-1 py-1 select-none [touch-action:pan-y] [-webkit-touch-callout:none]"
      onContextMenu={(event) => {
        event.preventDefault();
        cancelPress();
        setMenu(true);
      }}
      onPointerDown={(event) => {
        longPressed.current = false;
        if (event.pointerType === "mouse" || !event.isPrimary ||
          !event.currentTarget.contains(event.target as Node) || (event.target as Element).closest("[data-member-menu]")) return;
        cancelPress();
        press.current = {
          x: event.clientX, y: event.clientY,
          timer: setTimeout(() => {
            longPressed.current = true;
            setMenu(true);
          }, 550),
        };
      }}
      onPointerMove={(event) => {
        const start = press.current;
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancelPress();
      }}
      onPointerUp={cancelPress} onPointerCancel={cancelPress} onPointerLeave={cancelPress}>
      <UserInfoDialog userId={member.userId} presenceChatId={member.chatId} onLeaveForSharedPhoto={onClose}
        open={profile} onOpenChange={(open) => {
          if (open && longPressed.current) {
            longPressed.current = false;
            return;
          }
          setProfile(open);
        }} label={`View profile of ${name}`}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-left hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
        <IdentityAvatar name={name} avatarId={member.user.profile?.avatarId} className="size-9" />
        <span className="truncate text-sm font-medium" dir="auto">{name}</span>
      </UserInfoDialog>
      {(member.role === "OWNER" || member.role === "ADMIN") && <span className="rounded-full bg-primary/10 px-2 py-1 text-xs text-brand">
        {member.role === "OWNER" ? "Owner" : "Admin"}
      </span>}
      <Popover open={menu} onOpenChange={setMenu}>
        <PopoverTrigger asChild>
          <Button data-member-menu variant="ghost" size="icon" className="size-11" aria-label={`Actions for ${name}`}>
            <MoreHorizontal />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-48 space-y-1 p-1.5">
          <Button variant="ghost" className="w-full justify-start" onClick={() => {
            longPressed.current = false;
            setMenu(false);
            setProfile(true);
          }}>View profile</Button>
          {actions.map((action) => (
            <Button key={action.label} variant="ghost" className={`w-full justify-start ${action.destructive ? "text-destructive" : ""}`}
              onClick={() => {
                setMenu(false);
                onAction(action);
              }}>{action.label}</Button>
          ))}
        </PopoverContent>
      </Popover>
    </li>
  );
}
