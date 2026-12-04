import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSessionStore } from "@/features/auth/session-store";
import { getBlockedUsers, setUserBlocked, type BlockedUser } from "../api";

export function useBlockedUsers(enabled = true) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  return useQuery({
    queryKey: ["blocked-users", identity],
    queryFn: ({ signal }) => getBlockedUsers(signal),
    enabled,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useBlockUser() {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const cache = useQueryClient();
  const queryKey = ["blocked-users", identity];
  return useMutation({
    mutationFn: ({ user, blocked }: { user: BlockedUser; blocked: boolean }) =>
      setUserBlocked(user.id, blocked),
    onSuccess: async (_, { user, blocked }) => {
      await cache.cancelQueries({ queryKey });
      cache.setQueryData<BlockedUser[]>(queryKey, (users = []) => {
        const remaining = users.filter(({ id }) => id !== user.id);
        return blocked ? [user, ...remaining] : remaining;
      });
      await cache.invalidateQueries({ queryKey });
    },
  });
}
