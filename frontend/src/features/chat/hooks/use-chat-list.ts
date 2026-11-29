import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/auth/session-context";
import { useSessionStore } from "@/features/auth/session-store";
import { chatKeys, getChats } from "../api";

export function useChatList(enabled = true) {
  const { user } = useSession();
  const identity = useSessionStore((state) => state.tokens?.refreshToken);
  return useQuery({
    queryKey: chatKeys.list(identity),
    queryFn: () => getChats(user!.id),
    enabled: enabled && !!user,
    // Refresh periodically if a socket update was missed.
    refetchInterval: 10_000,
    retry: 1,
  });
}
