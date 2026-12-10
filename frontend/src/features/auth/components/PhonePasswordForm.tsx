import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { errorMessage, isUnauthorized } from "@/shared/lib/api";
import { completePhonePassword, signInWithPhonePassword } from "../api";
import type { PhoneFlow, PasswordGrant } from "../phone-flow";
import { PhoneSummary } from "./PhoneNumberForm";

export function PhonePasswordForm({ flow, grant, onChange, onComplete }: {
  flow: PhoneFlow;
  grant?: PasswordGrant;
  onChange: () => void;
  onComplete: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [invalidGrant, setInvalidGrant] = useState(false);
  const [error, setError] = useState("");
  const expiresAt = grant ? Date.parse(grant.expiresAt) : 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (grant && expiresAt <= Date.now()) {
      setInvalidGrant(true);
      return;
    }
    if (grant && password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    setError("");
    try {
      if (grant) await completePhonePassword(grant.grantId, password, confirmation);
      else await signInWithPhonePassword(flow.mobileNumber, password);
      onComplete();
    } catch (error) {
      if (grant && isUnauthorized(error)) setInvalidGrant(true);
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="grid w-full gap-4 text-left" onSubmit={(event) => void submit(event)}>
      <PhoneSummary flow={flow} onChange={onChange} disabled={pending} />
      {invalidGrant ? (
        <p role="alert" className="text-sm text-destructive">Your verification expired. Start again to verify your phone.</p>
      ) : (
        <>
          <input type="hidden" name="username" autoComplete="username" value={flow.mobileNumber} />
          <div className="grid gap-2">
            <Label htmlFor="login-password">{grant ? "New password" : "Password"}</Label>
            <Input id="login-password" name="password" type="password" minLength={8} maxLength={128}
              autoComplete={grant ? "new-password" : "current-password"} required readOnly={pending}
              value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          {grant && (
            <div className="grid gap-2">
              <Label htmlFor="confirm-password">Confirm password</Label>
              <Input id="confirm-password" name="confirm-password" type="password" autoComplete="new-password"
                minLength={8} maxLength={128} required readOnly={pending} value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)} />
            </div>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="min-h-11 w-full" disabled={pending}>{grant ? "Save password" : "Sign in"}</Button>
        </>
      )}
      {!grant && <Link to="/login/forgot-password" className="text-sm text-primary">Forgot password?</Link>}
      {invalidGrant && <Button type="button" onClick={onChange}>Verify phone again</Button>}
    </form>
  );
}
