import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { errorMessage } from "@/shared/lib/api";
import { requestPhoneCode, verifyPhoneCode } from "../api";

export function PhoneLoginForm() {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<Awaited<ReturnType<typeof requestPhoneCode>>>();
  const [now, setNow] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const expired = !!challenge && now >= Date.parse(challenge.expiresAt);
  const codeActive = !!challenge && !expired;
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (!challenge) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);

  async function requestCode() {
    setPending(true);
    setError("");
    try {
      const current = await requestPhoneCode(phone);
      const time = Date.now();
      setNow(time);
      setResendAt(time + 60_000);
      setChallenge(current);
      if (current.challengeId !== challenge?.challengeId) setCode("");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!codeActive) return requestCode();
    setPending(true);
    setError("");
    try {
      await verifyPhoneCode(phone, challenge.challengeId, code);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  function changePhone() {
    setChallenge(undefined);
    setCode("");
    setError("");
  }

  return (
    <form className="grid w-full gap-4 text-left" onSubmit={(event) => void submit(event)}>
      <div className="grid gap-2">
        <Label htmlFor="login-phone">Phone number</Label>
        <Input id="login-phone" name="tel" type="tel" inputMode="tel" autoComplete="tel"
          dir="ltr" required maxLength={11} pattern="[0۰٠][9۹٩][0-9۰-۹٠-٩]{9}" placeholder="09036070804"
          readOnly={!!challenge || pending} value={phone} onChange={(event) => setPhone(event.target.value)} />
        {!challenge && <p className="text-sm text-muted-foreground">Enter an 11-digit mobile number starting with 09.</p>}
      </div>
      {codeActive && (
        <div className="grid gap-2">
          <Label htmlFor="login-code">Verification code</Label>
          <Input key={challenge.challengeId} id="login-code" name="one-time-code" type="text"
            inputMode="numeric" autoComplete="one-time-code" dir="ltr"
            required maxLength={6} pattern="[0-9۰-۹٠-٩]{6}" readOnly={pending}
            value={code} onChange={(event) => setCode(event.target.value)} />
          <p className="text-sm text-muted-foreground" role="status">The code is valid for 3 minutes. Contact support to have it delivered to this number.</p>
        </div>
      )}
      {expired && <p className="text-sm" role="status">This code expired. Request a new one to continue.</p>}
      {!challenge && <p className="text-sm text-muted-foreground">Already have chats on an account without a phone number? Contact support to link your number first.</p>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" className="min-h-11 w-full" disabled={pending}>
        {pending ? "Please wait…" : codeActive ? "Verify and open chats" : "Request code"}
      </Button>
      {challenge && (
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="ghost" disabled={pending} onClick={changePhone}>Change number</Button>
          {codeActive && <Button type="button" variant="ghost" disabled={pending || wait > 0}
            onClick={() => void requestCode()}>{wait > 0 ? `Request again in ${wait}s` : "Request again"}</Button>}
        </div>
      )}
    </form>
  );
}
