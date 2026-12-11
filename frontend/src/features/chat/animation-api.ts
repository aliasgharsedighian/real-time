import { useQuery } from "@tanstack/react-query";
import { useSessionStore } from "@/features/auth/session-store";
import { uploadFile } from "@/features/uploads/api";
import { api } from "@/shared/lib/api";
import { customChatAnimation, type AnimationKind } from "./chat-animations";

type AnimationDescriptor = { id: string; kind: "STICKER" | "GIF" };
const path = "realtime/animations";

export const animationLibraryKey = (identity?: string) => ["saved-animations", identity];

export function useSavedAnimations(identity: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: animationLibraryKey(identity),
    enabled: !!identity && enabled,
    queryFn: async ({ signal }) =>
      (await api.get<AnimationDescriptor[]>(path, { signal })).data.map(({ id, kind }) =>
        customChatAnimation(id, kind === "STICKER" ? "sticker" : "gif"),
      ),
  });
}

export function useAnimationContent(id: string | undefined, enabled: boolean) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  return useQuery({
    queryKey: ["animation-content", identity, id],
    enabled: !!id && !!identity && enabled,
    queryFn: async ({ signal }) => (await api.get<Blob>(`${path}/${id}/content`, {
      signal,
      responseType: "blob",
    })).data,
    staleTime: Infinity,
    gcTime: 30_000,
    retry: false,
  });
}

export async function uploadAnimation(
  file: File,
  kind: AnimationKind,
  signal: AbortSignal,
) {
  return uploadFile<AnimationDescriptor>(
    `${path}/upload/${kind.toUpperCase()}`, file, signal, () => {},
  );
}

export async function saveAnimation(messageId: number) {
  return (await api.put<AnimationDescriptor>(`${path}/messages/${messageId}`)).data;
}

export async function removeSavedAnimation(id: string) {
  await api.delete(`${path}/${id}`);
}
