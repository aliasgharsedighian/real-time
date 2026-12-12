import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useSession } from "@/features/auth/session-context";
import { PhoneLoginForm } from "@/features/auth/components/PhoneLoginForm";
import { PhoneNumberForm } from "@/features/auth/components/PhoneNumberForm";
import { PhonePasswordForm } from "@/features/auth/components/PhonePasswordForm";
import { chatDestination, readPhoneFlow, storePhoneFlow, type PhoneFlow } from "@/features/auth/phone-flow";
import type { requestPhoneCode } from "@/features/auth/api";
import { Button } from "@/shared/ui/button";
import { errorMessage } from "@/shared/lib/api";
import { useSessionStore } from "@/features/auth/session-store";
import { Brand } from "@/shared/components/Brand";
import { BrandLoading } from "@/shared/components/BrandLoading";

type Step = "number" | "password" | "forgot" | "otp" | "new-password";

export default function LoginPage({ step = "number" }: { step?: Step }) {
  const { user, checking, error, retry } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [flow, setFlow] = useState(readPhoneFlow);
  const from: unknown = location.state?.from;
  const destination = from ? chatDestination(from) : flow?.destination ?? "/dashboard";
  const reset = step === "forgot" || (step !== "number" && flow?.intent === "reset");
  const numberPath = reset ? "/login/forgot-password" : "/login";
  const otp = step === "otp" ? flow?.challenge : undefined;
  const grant = step === "new-password" ? flow?.grant : undefined;

  function update(next: PhoneFlow) {
    storePhoneFlow(next);
    setFlow(next);
  }

  function start(mobileNumber: string, result: Awaited<ReturnType<typeof requestPhoneCode>>) {
    update({ mobileNumber, intent: reset ? "reset" : "login", destination,
      challenge: result.step === "otp" ? result : undefined });
    navigate(result.step === "otp" ? "/login/verify" : "/login/password");
  }

  function changeNumber() {
    if (flow) update({ mobileNumber: flow.mobileNumber, intent: reset ? "reset" : "login", destination });
    navigate(numberPath, { replace: true });
  }

  if (checking) return <BrandLoading message="Checking your session…" />;
  if (user) return <Navigate to={destination} replace />;
  if (step === "otp" && flow?.grant && Date.parse(flow.grant.expiresAt) > Date.now()) {
    return <Navigate to="/login/new-password" replace />;
  }
  if ((step === "password" && (!flow || flow.intent !== "login")) || (step === "otp" && !otp) ||
    (step === "new-password" && (!grant || Date.parse(grant.expiresAt) <= Date.now()))) {
    return <Navigate to={numberPath} replace />;
  }

  const title = {
    number: "Sign in with your phone",
    password: "Enter your password",
    forgot: "Forgot password?",
    otp: "Verify your phone",
    "new-password": reset ? "Reset your password" : "Set your password",
  }[step];

  return (
    <main className="brand-scene login-artwork grid min-h-dvh place-items-center p-5">
      <div className="brand-panel flex w-full max-w-md flex-col items-center gap-6 rounded-[2rem] p-6 py-10 text-center sm:p-10">
        <Link to="/" aria-label="BatGram home"><Brand variant="vertical" className="w-56" /></Link>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {step === "number" && <p className="text-muted-foreground">Enter your number to continue to your chats.</p>}
        {step === "forgot" && <p className="text-muted-foreground">Verify your phone to choose a new password.</p>}
        {error ? (
          <>
            <p role="alert">{errorMessage(error)}</p>
            <Button onClick={retry}>Try again</Button>
            <Button variant="outline" onClick={() => useSessionStore.getState().clear()}>Use another account</Button>
          </>
        ) : step === "number" || step === "forgot" ? (
          <PhoneNumberForm key={step} mobileNumber={flow?.mobileNumber} intent={reset ? "reset" : "login"} onStart={start} />
        ) : flow && otp ? (
          <PhoneLoginForm flow={flow} challenge={otp} onChange={changeNumber} onResend={(challenge) => update({ ...flow, challenge })}
            onVerified={(verified) => update({ ...flow, challenge: undefined, grant: verified })} />
        ) : flow && (
          <PhonePasswordForm key={step} flow={flow} grant={grant} onChange={changeNumber} onComplete={() => storePhoneFlow()} />
        )}
      </div>
    </main>
  );
}
