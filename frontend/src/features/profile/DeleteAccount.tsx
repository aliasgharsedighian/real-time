import { useRef, useState } from "react";
import { deleteAccount } from "@/features/auth/api";
import { useSessionStore } from "@/features/auth/session-store";
import { errorMessage } from "@/shared/lib/api";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const cancel = useRef<HTMLButtonElement>(null);

  async function confirm() {
    if (pending) return;
    const identity = useSessionStore.getState().tokens?.refreshToken;
    setPending(true);
    setError("");
    try {
      await deleteAccount();
      if (useSessionStore.getState().tokens?.refreshToken === identity)
        useSessionStore.getState().clear();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="brand-panel mx-auto mt-5 flex max-w-xl flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
      <h3 className="font-semibold">Delete account</h3>
      <Dialog open={open} onOpenChange={(next) => {
        if (pending) return;
        if (next) setError("");
        setOpen(next);
      }}>
        <DialogTrigger asChild>
          <Button variant="destructive">Delete account</Button>
        </DialogTrigger>
        <DialogContent
          showCloseButton={false}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancel.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Permanently delete your account?</DialogTitle>
            <DialogDescription>
              You’ll lose access to your account and Saved Messages. People you
              chatted with will keep their messages and shared files. They’ll
              see Deleted Account in place of your profile.
            </DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button ref={cancel} variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={pending} onClick={() => void confirm()}>
              {pending ? "Deleting…" : "Permanently delete account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
