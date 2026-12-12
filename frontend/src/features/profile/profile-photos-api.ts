import type { QueryClient } from "@tanstack/react-query";
import { chatKeys } from "@/features/chat/api";
import type { MediaFile } from "@/features/uploads/api";
import { api } from "@/shared/lib/api";
import type { Profile, User } from "@/shared/lib/types";

export function profilePhotosKey(identity: string | undefined, userId: number) {
  return ["profile-photos", identity, userId] as const;
}

export async function getProfilePhotos(userId: number, signal: AbortSignal) {
  return (await api.get<MediaFile[]>(`files/profile-photos/${userId}`, { signal })).data;
}

export async function deleteProfilePhoto(id: string) {
  return (await api.delete<Profile>(`files/avatar/${id}`)).data;
}

export function updateProfilePhotoCache(
  cache: QueryClient,
  identity: string | undefined,
  userId: number,
  profile: Profile,
) {
  for (const key of [["session", identity], ["user-profile", identity, userId]]) {
    cache.setQueryData<User>(key, (user) => {
      if (!user || user.id !== userId) return user;
      return { ...user, profile: user.profile ? { ...user.profile, avatarId: profile.avatarId } : profile };
    });
  }
  void cache.invalidateQueries({ queryKey: chatKeys.list(identity) });
  void cache.invalidateQueries({ queryKey: profilePhotosKey(identity, userId) });
}
