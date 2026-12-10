export type PhoneChallenge = { step: "otp"; challengeId: string; expiresAt: string };
export type PasswordGrant = { grantId: string; expiresAt: string };
export type PhoneIntent = "login" | "reset";

export type PhoneFlow = {
  mobileNumber: string;
  intent: PhoneIntent;
  destination: string;
  challenge?: PhoneChallenge;
  grant?: PasswordGrant;
};

const key = "batgram.phone-flow";

export function chatDestination(from: unknown) {
  return typeof from === "string" && /^\/dashboard(?:[/?#]|$)/.test(from) ? from : "/dashboard";
}

export function readPhoneFlow(): PhoneFlow | undefined {
  try {
    const flow = JSON.parse(sessionStorage.getItem(key) ?? "null") as PhoneFlow | null;
    if (flow && typeof flow.mobileNumber === "string") {
      return { ...flow, destination: chatDestination(flow.destination) };
    }
  } catch {
    // The form can continue in memory when session storage is unavailable.
  }
}

export function storePhoneFlow(flow?: PhoneFlow) {
  try {
    if (flow) sessionStorage.setItem(key, JSON.stringify(flow));
    else sessionStorage.removeItem(key);
  } catch {
    // The form can continue in memory when session storage is unavailable.
  }
}
