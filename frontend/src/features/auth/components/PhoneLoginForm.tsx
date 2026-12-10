import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/shared/ui/input-otp";
import { Label } from "@/shared/ui/label";
import { errorMessage } from "@/shared/lib/api";
import { requestPhoneCode, verifyPhoneCode } from "../api";

const codeLength = 6;
const digits = "[0-9۰-۹٠-٩]";

export function PhoneLoginForm() {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<Awaited<ReturnType<typeof requestPhoneCode>>>();
  const [now, setNow] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const expiresAt = challenge ? Date.parse(challenge.expiresAt) : 0;
  const secondsLeft = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const codeActive = !!challenge && secondsLeft > 0;
  const countdown = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`;

  useEffect(() => {
    if (!codeActive) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [codeActive]);

  useEffect(() => {
    if (!codeActive || pending || !window.isSecureContext || !("OTPCredential" in window) || !navigator.credentials) return;
    const controller = new AbortController();
    const options: CredentialRequestOptions & { otp: { transport: ["sms"] } } = {
      otp: { transport: ["sms"] },
      signal: controller.signal,
    };
    void navigator.credentials.get(options).then((credential) => {
      if (controller.signal.aborted || Date.now() >= expiresAt || !credential || !("code" in credential)) return;
      const smsCode = credential.code;
      if (typeof smsCode === "string" && /^[0-9]{6}$/.test(smsCode)) {
        setCode((current) => current || smsCode);
      }
    }).catch(() => {
      // Manual entry remains available when the browser declines WebOTP.
    });
    return () => controller.abort();
  }, [challenge?.challengeId, codeActive, expiresAt, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (challenge && Date.now() < expiresAt) {
        if (code.length === codeLength) await verifyPhoneCode(phone, challenge.challengeId, code);
      } else {
        const current = await requestPhoneCode(phone);
        setNow(Date.now());
        setChallenge(current);
        setCode("");
      }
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
      {challenge ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="grid gap-1">
            <span className="text-sm text-muted-foreground">Phone number</span>
            <bdi className="font-medium tabular-nums" dir="ltr">{phone}</bdi>
          </div>
          <Button type="button" variant="ghost" disabled={pending} onClick={changePhone}>Change number</Button>
        </div>
      ) : (
        <>
          <div className="grid gap-2">
            <Label htmlFor="login-phone">Phone number</Label>
            <Input id="login-phone" name="tel" type="tel" inputMode="tel" autoComplete="tel"
              dir="ltr" required maxLength={11} pattern="[0۰٠][9۹٩][0-9۰-۹٠-٩]{9}" placeholder="09036070804"
              readOnly={pending} value={phone} onChange={(event) => setPhone(event.target.value)} />
            <p className="text-sm text-muted-foreground">Enter an 11-digit mobile number starting with 09.</p>
          </div>
          <p className="text-sm text-muted-foreground">Already have chats on an account without a phone number? Contact support to link your number first.</p>
        </>
      )}
      {codeActive && (
        <div className="grid gap-2">
          <Label htmlFor="login-code">Verification code</Label>
          <InputOTP key={challenge.challengeId} id="login-code" name="one-time-code" inputMode="numeric"
            autoComplete="one-time-code" autoFocus required aria-describedby="login-code-help"
            maxLength={codeLength} pattern={`^${digits}{0,6}$`} disabled={pending} value={code}
            onChange={setCode} containerClassName="w-full" pushPasswordManagerStrategy="none">
            <InputOTPGroup aria-hidden="true" dir="ltr" className="grid w-full grid-cols-6">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <InputOTPSlot key={index} index={index} className="h-11 w-full text-lg tabular-nums" />
              ))}
            </InputOTPGroup>
          </InputOTP>
          <p id="login-code-help" className="text-sm text-muted-foreground">Contact support to have the code delivered to this number.</p>
        </div>
      )}
      {challenge && !codeActive && <p className="text-sm" role="status">This code expired. Request a new one to continue.</p>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" className="min-h-11 w-full" disabled={pending || (codeActive && code.length !== codeLength)}>
        {pending ? "Please wait…" : codeActive ? "Verify and open chats" : challenge ? "Request again" : "Request code"}
      </Button>
      {codeActive && (
        <Button type="button" variant="ghost" className="justify-self-end tabular-nums" disabled>
          Request again in {countdown}
        </Button>
      )}
    </form>
  );
}
