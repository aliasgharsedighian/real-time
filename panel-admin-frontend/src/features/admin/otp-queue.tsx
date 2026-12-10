"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { queryString, type ApiRequest, type List } from "./admin-api";
import { date, ErrorMessage, Loading, Pager, Panel, tableStyle, useAdminQuery } from "./admin-ui";

type PendingOtp = {
  id: string;
  phoneNumber: string;
  createdAt: string;
  lastRequestedAt: string;
  expiresAt: string;
};

function CodeCell({ otp, api }: { otp: PendingOtp; api: ApiRequest }) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCode("");
      setExpired(true);
    }, Math.max(0, Date.parse(otp.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [otp.expiresAt]);

  async function reveal() {
    setPending(true);
    setError(null);
    try {
      const result = await api<{ code: string; expiresAt: string }>(`otp/${otp.id}/reveal`, "POST");
      if (Date.parse(result.expiresAt) > Date.now()) setCode(result.code);
    } catch (error) {
      setError(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <td>
      {expired ? "Expired" : code ? (
        <div className="flex items-center gap-2">
          <code className="font-semibold tabular-nums" dir="ltr">{code}</code>
          <Button size="sm" variant="ghost" onClick={() => setCode("")}>Hide</Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => void reveal()}>
          {pending ? "Loading…" : "Reveal code"}
        </Button>
      )}
      <ErrorMessage error={error} />
    </td>
  );
}

export function OtpQueuePage({ api }: { api: ApiRequest }) {
  const [page, setPage] = useState(1);
  const queue = useAdminQuery<List<PendingOtp>>(api, queryString("otp", { page }), true, 5_000);
  return (
    <Panel title="Pending sign-in codes">
      <p className="mb-4 text-sm text-muted-foreground">Deliver the code directly to the phone number shown here. Each reveal is recorded in the audit history.</p>
      <ErrorMessage error={queue.error} />
      <Loading pending={queue.isPending} />
      {!queue.error && queue.data && (
        <>
          <div className="overflow-auto">
            <table className={tableStyle}>
              <thead><tr><th>Phone number</th><th>Last requested</th><th>Expires</th><th>Code</th></tr></thead>
              <tbody>
                {queue.data.data.map((otp) => (
                  <tr key={otp.id}>
                    <td><bdi>{otp.phoneNumber}</bdi></td>
                    <td>{date(otp.lastRequestedAt)}</td>
                    <td>{date(otp.expiresAt)}</td>
                    <CodeCell api={api} otp={otp} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {queue.data.data.length === 0 && <p className="mt-3 text-sm">No pending codes on this page.</p>}
          <Pager page={page} total={queue.data.total} onPage={setPage} />
        </>
      )}
    </Panel>
  );
}
