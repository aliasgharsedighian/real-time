import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { DashboardLink, useDashboardNavigate } from "@/app/dashboard-navigation";
import { useSessionStore } from "@/features/auth/session-store";
import { BrandLoading } from "@/shared/components/BrandLoading";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { errorMessage } from "@/shared/lib/api";
import { useConnectionWait } from "@/shared/lib/connection";
import { Button } from "@/shared/ui/button";
import { chatKeys } from "./api";
import { getChannelInvite, joinChannel } from "./channel-api";
import { subscriberCount } from "./chat-identity";

export default function ChannelInvitePage() {
  const { code = "" } = useParams();
  return <ChannelInvite key={code} code={code} />;
}

function ChannelInvite({ code }: { code: string }) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const cache = useQueryClient();
  const navigate = useDashboardNavigate();
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(code);
  const invite = useQuery({
    queryKey: ["channel-invite", identity, code],
    queryFn: ({ signal }) => getChannelInvite(code, signal),
    enabled: valid,
    retry: false,
  });
  const join = useMutation({
    mutationFn: () => joinChannel(code),
    onSuccess: ({ id }) => {
      void cache.invalidateQueries({ queryKey: chatKeys.list(identity) });
      void cache.invalidateQueries({ queryKey: chatKeys.history(identity, id) });
      navigate(`/dashboard/websocket/${id}`);
    },
  });
  const waiting = useConnectionWait(invite.error);
  if (valid && (invite.isPending || (!invite.data && waiting))) return <BrandLoading />;

  return (
    <div className="m-auto w-full max-w-md p-4 sm:p-8">
      <section className="space-y-4 rounded-2xl border bg-card p-6 text-center">
        {valid && invite.data ? (
          <>
            <IdentityAvatar name={invite.data.name} className="mx-auto size-16 text-2xl" />
            <h1 className="break-words text-xl font-semibold" dir="auto">{invite.data.name}</h1>
            <p className="text-sm text-muted-foreground">{subscriberCount(invite.data.subscribers)}</p>
            {invite.data.description && <p className="whitespace-pre-wrap break-words text-sm" dir="auto">{invite.data.description}</p>}
            <Button className="w-full" disabled={join.isPending} onClick={() => join.mutate()}>
              {join.isPending ? "Joining…" : "Join channel"}
            </Button>
            {join.isError && <p role="alert" className="text-sm text-destructive">{errorMessage(join.error)}</p>}
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Invitation unavailable</h1>
            {valid && invite.isError && <p role="alert" className="text-sm text-muted-foreground">{errorMessage(invite.error)}</p>}
            <Button asChild variant="outline"><DashboardLink to="/dashboard">Back to chats</DashboardLink></Button>
          </>
        )}
      </section>
    </div>
  );
}
