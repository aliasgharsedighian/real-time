import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useDashboardNavigate } from "@/app/dashboard-navigation";
import { MessageCircle, Users, ArrowLeft } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Button } from "@/shared/ui/button";
import { displayName, type User } from "@/shared/lib/types";
import { errorMessage } from "@/shared/lib/api";
import { useSessionStore } from "@/features/auth/session-store";
import { chatKeys, createChat } from "../api";
import { ContactPicker } from "./ContactPicker";
import { ChannelSettingsForm } from "./ChannelSettingsForm";
import { saveChannel, type ChannelSettings } from "../channel-api";
import { Megaphone } from "lucide-react";

type ConversationMode = "direct" | "group" | "channel";

export function NewChatDialog({
  open,
  onOpenChange,
  fixedMode,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fixedMode?: ConversationMode;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={onCloseAutoFocus}>
        <NewConversation
          key={String(open)}
          onClose={() => onOpenChange(false)}
          fixedMode={fixedMode}
        />
      </DialogContent>
    </Dialog>
  );
}

function NewConversation({
  onClose,
  fixedMode,
}: {
  onClose: () => void;
  fixedMode?: ConversationMode;
}) {
  const [mode, setMode] = useState(fixedMode ?? "direct");
  const [step, setStep] = useState<"people" | "details">("people");
  const [selected, setSelected] = useState<User[]>([]);
  const [name, setName] = useState("");
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const cache = useQueryClient();
  const navigate = useDashboardNavigate();
  const creation = useMutation({
    mutationFn: (settings?: ChannelSettings) =>
      settings ? saveChannel(settings) : createChat(
        selected.map((u) => u.id),
        "",
        mode === "group" ? { name: name.trim() } : undefined,
      ),
    onSuccess: (chat) => {
      void cache.invalidateQueries({ queryKey: chatKeys.list(identity) });
      onClose();
      navigate(`/dashboard/websocket/${chat.id}`);
    },
  });
  if (mode === "channel") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>New channel</DialogTitle>
          <DialogDescription>Publish posts and files for your subscribers.</DialogDescription>
        </DialogHeader>
        <ChannelSettingsForm
          pending={creation.isPending}
          submitLabel="Create channel"
          onBack={fixedMode ? undefined : () => {
            creation.reset();
            setMode("direct");
          }}
          onSubmit={(settings) => creation.mutate(settings)}
        />
        {creation.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(creation.error)}</p>}
      </>
    );
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {step === "details" ? "Name your group" : fixedMode === "group" ? "New group" : fixedMode === "direct" ? "Direct message" : "New conversation"}
        </DialogTitle>
        <DialogDescription>
          {step === "details"
            ? "Choose a name everyone will recognize. You can change it later."
            : fixedMode === "group" ? "Choose members for your group."
              : fixedMode === "direct" ? "Choose a contact to message privately."
                : "Start a chat, create a group, or publish to a channel."}
        </DialogDescription>
      </DialogHeader>
      {step === "people" ? (
        <>
          {!fixedMode && <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            aria-label="Conversation type"
          >
            {(["direct", "group", "channel"] as const).map((value) => (
              <Button
                key={value}
                variant={mode === value ? "default" : "outline"}
                aria-pressed={mode === value}
                onClick={() => {
                  setMode(value);
                  setSelected([]);
                  creation.reset();
                }}
                disabled={creation.isPending}
              >
                {value === "direct" ? <MessageCircle /> : value === "group" ? <Users /> : <Megaphone />}
                {value === "direct" ? "Direct message" : value === "group" ? "New group" : "New channel"}
              </Button>
            ))}
          </div>}
          <ContactPicker
            selected={selected}
            onChange={setSelected}
            limit={mode === "direct" ? 1 : 99}
            disabled={creation.isPending}
          />
          <Button
            disabled={!selected.length || creation.isPending}
            onClick={() =>
              mode === "group" ? setStep("details") : creation.mutate()
            }
          >
            {creation.isPending
              ? "Opening…"
              : mode === "group"
                ? `Next · ${selected.length} selected`
                : "Start conversation"}
          </Button>
        </>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && !creation.isPending) creation.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="group-name">Group name</Label>
            <Input
              id="group-name"
              autoFocus
              maxLength={100}
              dir="auto"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Design team"
              disabled={creation.isPending}
            />
            <p className="text-right text-xs text-muted-foreground">
              {name.length}/100
            </p>
          </div>
          <div className="rounded-xl bg-muted/50 p-3">
            <p className="mb-1 text-sm font-medium">
              {selected.length + 1} members, including you
            </p>
            <p className="break-words text-sm text-muted-foreground">
              {selected.map(displayName).join(", ")}
            </p>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            You’ll be the group owner. Members can see the group’s message
            history. You can add or remove people from group info.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={creation.isPending}
              onClick={() => setStep("people")}
            >
              <ArrowLeft />
              Back
            </Button>
            <Button
              type="submit"
              className="flex-1"
              disabled={!name.trim() || creation.isPending}
            >
              {creation.isPending ? "Creating group…" : "Create group"}
            </Button>
          </div>
        </form>
      )}
      {creation.isError && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(creation.error)}
        </p>
      )}
    </>
  );
}
