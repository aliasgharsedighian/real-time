import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { errorMessage } from "@/shared/lib/api";
import { requestPhoneCode } from "../api";
import type { PhoneFlow, PhoneIntent } from "../phone-flow";

export function PhoneNumberForm({ mobileNumber = "", intent, onStart }: {
  mobileNumber?: string;
  intent: PhoneIntent;
  onStart: (mobile: string, result: Awaited<ReturnType<typeof requestPhoneCode>>) => void;
}) {
  const [phone, setPhone] = useState(mobileNumber);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      onStart(phone, await requestPhoneCode(phone, intent));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid w-full gap-4 text-left" onSubmit={(event) => void submit(event)}>
      <div className="grid gap-2">
        <Label htmlFor="login-phone">Phone number</Label>
        <Input id="login-phone" name="tel" type="tel" inputMode="tel" autoComplete="tel"
          dir="ltr" required maxLength={11} pattern="[0۰٠][9۹٩][0-9۰-۹٠-٩]{9}" placeholder="09036070804"
          readOnly={pending} value={phone} onChange={(event) => setPhone(event.target.value)} />
        <p className="text-sm text-muted-foreground">Enter an 11-digit mobile number starting with 09.</p>
      </div>
      {intent === "login" && (
        <p className="text-sm text-muted-foreground">Already have chats on an account without a phone number? Contact support to link your number first.</p>
      )}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" className="min-h-11 w-full" disabled={pending}>
        {intent === "reset" ? "Request recovery code" : "Continue"}
      </Button>
      {intent === "reset" && <Link to="/login" className="text-sm text-primary">Back to sign in</Link>}
    </form>
  );
}

export function PhoneSummary({ flow, onChange, disabled }: { flow: PhoneFlow; onChange: () => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="grid gap-1">
        <span className="text-sm text-muted-foreground">Phone number</span>
        <bdi className="font-medium tabular-nums" dir="ltr">{flow.mobileNumber}</bdi>
      </div>
      <Button type="button" variant="ghost" disabled={disabled} onClick={onChange}>Change number</Button>
    </div>
  );
}
