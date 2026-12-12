import { useQuery } from "@tanstack/react-query";
import { DashboardLink } from "@/app/dashboard-navigation";
import { ChevronRight, Clock3, Database } from "lucide-react";
import { useSessionStore } from "@/features/auth/session-store";
import { api } from "@/shared/lib/api";
import { useConnectionWait } from "@/shared/lib/connection";
import { Button } from "@/shared/ui/button";

type Usage = {
  storageBytes: string;
  usedBytes: string;
  remainingBytes: string;
  plan: { name: string } | null;
  categories: { kind: string; bytes: string; count: number }[];
};
type Plan = { id: number; name: string; months: number; storageBytes: string; contactLimit: number | null };
const labels = { IMAGE: "Photos", VIDEO: "Videos", MUSIC: "Music", AUDIO: "Voice and audio", DOCUMENT: "Files" };

function formatBytes(bytes: string) {
  const amount = Number(bytes);
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log10(Math.max(1, amount)) / 3)));
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount / 1000 ** index) + " " + units[index];
}

function useStorageQuery<T>(path: string) {
  const sessionId = useSessionStore((state) => state.tokens?.sessionId);
  return useQuery({
    queryKey: [path, sessionId],
    queryFn: async ({ signal }) => (await api.get<T>(path, { signal })).data,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export default function StorageUsagePage() {
  const { data, isPending, isError, error, refetch } = useStorageQuery<Usage>("files/usage");
  const waiting = useConnectionWait(error);
  const byKind = new Map(data?.categories.map((category) => [category.kind, category]));
  const other = data?.categories.filter(({ kind }) => !Object.hasOwn(labels, kind)) ?? [];
  const percent = data && Number(data.storageBytes) > 0
    ? Math.min(100, 100 * Number(data.usedBytes) / Number(data.storageBytes)) : 0;
  return <div className="brand-scene flex-1 p-4 pb-8 sm:p-8">
    <div className="mx-auto grid max-w-xl gap-4">
      <section className="brand-panel rounded-3xl p-5 sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 font-semibold"><Database className="size-5 text-brand" /> Account storage</h2>
        {(isPending || (!data && waiting)) && <p role="status">Loading storage usage…</p>}
        {isError && !waiting && <div role="alert" className="grid justify-items-start gap-2"><p>Storage usage could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Retry</Button></div>}
        {data && <>
          <dl className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            {[["Used", data.usedBytes], ["Remaining", data.remainingBytes], ["Total", data.storageBytes]].map(([label, amount]) =>
              <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="mt-1 text-lg font-semibold">{formatBytes(amount)}</dd></div>)}
          </dl>
          <progress aria-label="Storage used" className="h-2 w-full overflow-hidden rounded-full accent-primary" value={percent} max={100} />
          <p className="mt-2 text-sm text-muted-foreground">{data.plan?.name ?? "Free plan"}</p>
        </>}
      </section>
      <section className="brand-panel flex gap-3 rounded-3xl p-5 sm:p-6">
        <Clock3 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand" />
        <div>
          <h2 className="font-semibold">File retention</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Without an active subscription, your files are automatically deleted 30 days after upload.
          </p>
        </div>
      </section>
      {data && <section className="brand-panel rounded-3xl p-5 sm:p-6">
        <h2 className="mb-2 font-semibold">Usage by file type</h2>
        <dl className="divide-y divide-border">
          {[...Object.entries(labels), ...other.map(({ kind }) => [kind, kind])].map(([kind, label]) => {
            const row = byKind.get(kind);
            return <div key={kind} className="flex items-center justify-between gap-3 py-3 text-sm">
              <dt>{label}</dt><dd className="text-right font-medium">{formatBytes(row?.bytes ?? "0")} <span className="ml-2 text-muted-foreground">· {row?.count ?? 0}</span></dd>
            </div>;
          })}
        </dl>
      </section>}
      <DashboardLink to="/dashboard/settings/subscriptions" className="brand-panel flex items-center justify-between gap-3 rounded-3xl p-5 text-sm font-medium hover:text-brand">
        Need more storage? View subscription plans <ChevronRight className="size-4 shrink-0" />
      </DashboardLink>
    </div>
  </div>;
}

export function StorageSubscriptionsPage() {
  const { data, isPending, isError, error, refetch } = useStorageQuery<Plan[]>("files/storage-plans");
  const waiting = useConnectionWait(error);
  return <div className="brand-scene flex-1 p-4 pb-8 sm:p-8">
    <div className="mx-auto grid max-w-xl gap-4">
      <section className="brand-panel rounded-3xl p-5 sm:p-6">
        <h2 className="mb-3 font-semibold">Available plans</h2>
        {(isPending || (!data && waiting)) && <p role="status">Loading plans…</p>}
        {isError && !waiting && <div role="alert" className="grid justify-items-start gap-2"><p>Plans could not be loaded.</p><Button variant="outline" onClick={() => void refetch()}>Retry</Button></div>}
        {data?.length === 0 && <p className="text-muted-foreground">No subscription plans are available yet.</p>}
        {data && data.length > 0 && <>
          <ul className="divide-y divide-border">
            {data.map((plan) => <li key={plan.id} className="py-3">
              <p className="font-medium">{plan.name}</p>
              <p className="text-sm text-muted-foreground">{formatBytes(plan.storageBytes)} storage · {plan.months} {plan.months === 1 ? "month" : "months"}</p>
            </li>)}
          </ul>
          <DashboardLink to="/dashboard/tickets" className="mt-3 inline-block text-sm font-medium text-brand hover:underline">Contact support to upgrade</DashboardLink>
        </>}
      </section>
    </div>
  </div>;
}
