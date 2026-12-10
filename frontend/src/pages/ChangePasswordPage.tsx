import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { changePassword } from "@/features/auth/api";
import { errorMessage } from "@/shared/lib/api";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

export default function ChangePasswordPage() {
  const cache = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const currentPassword = String(values.get("currentPassword"));
    const password = String(values.get("password"));
    const confirmPassword = String(values.get("confirmPassword"));

    setSaved(false);
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    try {
      await changePassword({ currentPassword, password, confirmPassword });
      form.reset();
      void cache.invalidateQueries({ queryKey: ["device-sessions"] });
      setSaved(true);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="brand-scene flex-1 p-4 pb-8 sm:p-8">
      <form className="brand-panel mx-auto grid max-w-xl gap-5 rounded-3xl p-6" onSubmit={(event) => void submit(event)}>
        <p className="text-sm text-muted-foreground">Changing your password signs out your other devices.</p>
        <div className="grid gap-2">
          <Label htmlFor="current-password">Current password</Label>
          <Input id="current-password" name="currentPassword" type="password" autoComplete="current-password"
            required minLength={8} maxLength={128} readOnly={pending} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="new-password">New password</Label>
          <Input id="new-password" name="password" type="password" autoComplete="new-password"
            required minLength={8} maxLength={128} readOnly={pending} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="confirm-new-password">Confirm new password</Label>
          <Input id="confirm-new-password" name="confirmPassword" type="password" autoComplete="new-password"
            required minLength={8} maxLength={128} readOnly={pending} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {saved && <p role="status" className="text-sm text-brand">Password changed.</p>}
        <Button type="submit" className="min-h-11 justify-self-start" disabled={pending}>
          {pending ? "Saving…" : "Change password"}
        </Button>
      </form>
    </div>
  );
}
