import { api, unwrap } from "@/shared/lib/api";
import type { ApiResponse } from "@/shared/lib/types";
import type { ChannelVisibility, ChatDetails } from "./types";

export interface ChannelSettings {
  name: string;
  description: string;
  visibility: ChannelVisibility;
}

interface ChannelInvite {
  name: string;
  description: string | null;
  subscribers: number;
}

export interface ChannelView {
  postId: number;
  viewCount: number;
}

export async function syncChannelViews(
  chatId: number,
  messageIds: number[],
  seenMessageIds: number[],
  identity: string,
) {
  const { data } = await api.post<ApiResponse<ChannelView[]>>(
    `realtime/chats/${chatId}/channel-views`,
    { messageIds, seenMessageIds },
    {
      _sessionIdentity: identity,
      ...(seenMessageIds.length && { adapter: "fetch", fetchOptions: { keepalive: true } }),
    },
  );
  return unwrap(data);
}

export async function saveChannel(settings: ChannelSettings, id?: number) {
  const response = id === undefined
    ? await api.post<ApiResponse<ChatDetails>>("realtime/channels", settings)
    : await api.patch<ApiResponse<ChatDetails>>(`realtime/channels/${id}`, settings);
  return unwrap(response.data);
}

export async function getChannelInvite(code: string, signal?: AbortSignal) {
  const { data } = await api.get<ApiResponse<ChannelInvite>>(`realtime/channel-invites/${code}`, { signal });
  return unwrap(data);
}

export async function joinChannel(code: string) {
  const { data } = await api.post<ApiResponse<{ id: number }>>(`realtime/channel-invites/${code}`);
  return unwrap(data);
}

export async function setChannelAdmin(id: number, userId: number, admin: boolean) {
  const url = `realtime/channels/${id}/admins/${userId}`;
  if (admin) await api.put(url);
  else await api.delete(url);
}
