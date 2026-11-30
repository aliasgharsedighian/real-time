import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/auth/session-context";
import { useSessionStore } from "@/features/auth/session-store";
import { chatKeys, getChats } from "../api";
import { useSocketConnected } from "./use-socket-connected";

export function useChatList(enabled = true) {
  const { user } = useSession();
  const identity = useSessionStore((state) => state.tokens?.refreshToken);
  const connected = useSocketConnected();
  return useQuery({
    queryKey: chatKeys.list(identity),
    queryFn: () => getChats(user!.id),
    enabled: enabled && !!user && connected,
    staleTime: 60_000,
    // Keep a slower fallback for changes missed by the live event stream.
    refetchInterval: 60_000,
    retry: 1,
  });
}
