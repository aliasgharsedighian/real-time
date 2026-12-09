import { Bookmark, Headphones, Megaphone, Menu, MessageCircle, Moon, Phone, Settings, UserRound, Users, UsersRound, X } from "lucide-react";
import { useRef, useState } from "react";
import { DashboardLink } from "@/app/dashboard-navigation";
import { useSession } from "@/features/auth/session-context";
import { Brand } from "@/shared/components/Brand";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { useTheme } from "@/shared/components/ThemeProvider";
import { useIsMobile } from "@/shared/hooks/use-mobile";
import { displayName } from "@/shared/lib/types";
import { Button } from "@/shared/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/shared/ui/sheet";
import { Switch } from "@/shared/ui/switch";
import { version } from "../../../../package.json";
import { useHorizontalSwipe } from "../hooks/use-horizontal-swipe";

const menuRow = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-brand";

export function ChatMenu({
  savedChatId,
  openConversation,
}: {
  savedChatId?: number;
  openConversation?: (mode: "direct" | "group" | "channel") => void;
}) {
  const { user } = useSession();
  const { theme, toggleTheme } = useTheme();
  const name = displayName(user);
  const nextMode = useRef<Parameters<NonNullable<typeof openConversation>>[0] | undefined>(undefined);
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [dismissOffset, setDismissOffset] = useState(0);
  const swipe = useHorizontalSwipe({
    enabled: isMobile && open,
    allowInteractiveStart: true,
    minOffset: -Infinity,
    maxOffset: 0,
    threshold: 64,
    onCommit: (_direction, offset) => {
      setDismissOffset(offset);
      setOpen(false);
    },
  });
  const offset = open ? swipe.offset : dismissOffset;

  return (
    <Sheet open={open} onOpenChange={(nextOpen) => {
      setDismissOffset(0);
      setOpen(nextOpen);
    }}>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label="Open BatGram menu"
          className="size-11 shrink-0 rounded-xl border-sidebar-border bg-background/40 text-brand"
        >
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        showCloseButton={false}
        aria-describedby={undefined}
        className={`w-[min(21rem,86vw)] gap-0 border-sidebar-border bg-sidebar text-sidebar-foreground max-md:touch-pan-y motion-reduce:animate-none motion-reduce:transition-none ${swipe.dragging || !open ? "transition-none" : "transition-[translate] duration-200"}`}
        style={offset ? { translate: `max(-100%, ${offset}px)` } : undefined}
        {...swipe.handlers}
        onClickCapture={(event) => {
          if (event.detail === 0 || !swipe.suppressClick.current) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onCloseAutoFocus={() => {
          if (nextMode.current) openConversation?.(nextMode.current);
          nextMode.current = undefined;
        }}
      >
        <SheetTitle className="sr-only">BatGram menu</SheetTitle>
        <header className="relative shrink-0 border-b border-sidebar-border bg-[radial-gradient(ellipse_at_top_left,var(--brand-halo),transparent_75%)] px-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-5">
          <IdentityAvatar
            avatarId={user?.profile?.avatarId}
            name={name}
            className="size-16 border-2 text-xl"
          />
          <p className="mt-3 truncate text-lg font-semibold" dir="auto">{name}</p>
          <SheetClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close BatGram menu"
              className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 size-11 rounded-xl border border-sidebar-border bg-sidebar-accent text-brand hover:border-brand/50 hover:bg-brand/10 hover:text-brand"
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </SheetClose>
        </header>
        <nav aria-label="BatGram navigation" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-3">
          <div className="space-y-1">
            <SheetClose asChild>
              <DashboardLink to="/dashboard" className={menuRow}><MessageCircle />Chats</DashboardLink>
            </SheetClose>
            <SheetClose asChild>
              <DashboardLink to="/dashboard/profile" className={menuRow}><UserRound />My profile</DashboardLink>
            </SheetClose>
          </div>
          <div className="space-y-1 border-t border-sidebar-border pt-2">
            {openConversation && <>
            <SheetClose asChild>
              <button type="button" className={menuRow} onClick={() => { nextMode.current = "direct"; }}>
                <MessageCircle />Direct message
              </button>
            </SheetClose>
            <SheetClose asChild>
              <button type="button" className={menuRow} onClick={() => { nextMode.current = "group"; }}>
                <UsersRound />New group
              </button>
            </SheetClose>
            <SheetClose asChild>
              <button type="button" className={menuRow} onClick={() => { nextMode.current = "channel"; }}>
                <Megaphone />New channel
              </button>
            </SheetClose>
            <SheetClose asChild>
              <button type="button" className={menuRow} onClick={() => { nextMode.current = "direct"; }}>
                <Users />Contacts
              </button>
            </SheetClose>
            </>}
            <SheetClose asChild>
              <DashboardLink to="/dashboard/calls" className={menuRow}><Phone />Calls</DashboardLink>
            </SheetClose>
            {savedChatId !== undefined && (
              <SheetClose asChild>
                <DashboardLink to={`/dashboard/websocket/${savedChatId}`} className={menuRow}>
                  <Bookmark />Saved Messages
                </DashboardLink>
              </SheetClose>
            )}
          </div>
          <div className="space-y-1 border-t border-sidebar-border pt-2">
            <SheetClose asChild>
              <DashboardLink to="/dashboard/settings" className={menuRow}><Settings />Settings</DashboardLink>
            </SheetClose>
            <div className="flex min-h-11 items-center gap-3 px-3 text-sm font-medium">
              <Moon aria-hidden="true" className="size-5 text-brand" />
              <label htmlFor="drawer-night-mode" className="flex-1 cursor-pointer">Night mode</label>
              <Switch id="drawer-night-mode" checked={theme === "dark"} onCheckedChange={toggleTheme} />
            </div>
            <SheetClose asChild>
              <DashboardLink to="/dashboard/tickets" className={menuRow}><Headphones />Tickets</DashboardLink>
            </SheetClose>
          </div>
        </nav>
        <footer className="shrink-0 border-t border-sidebar-border px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Brand className="w-32" />
          <p className="mt-1 text-xs text-muted-foreground">Version {version}</p>
        </footer>
      </SheetContent>
    </Sheet>
  );
}
