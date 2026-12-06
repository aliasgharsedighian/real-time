import { useQuery } from "@tanstack/react-query";
import { api } from "@/shared/lib/api";
import { useSessionStore } from "@/features/auth/session-store";

export interface MediaFile {
  id: string;
  kind: "IMAGE" | "VIDEO" | "AUDIO" | "MUSIC" | "DOCUMENT";
  mimeType: string;
  size: number;
  width: number;
  height: number;
  duration?: number | null;
  title?: string | null;
  artist?: string | null;
  expiredAt?: string | null;
}
export interface UploadPolicy {
  documentExtensions?: string[];
  audioMimeTypes: string[];
  imageMimeTypes: string[];
  videoMimeTypes: string[];
}
export function useUploadPolicy() {
  const identity = useSessionStore((s) => s.tokens?.sessionId);
  return useQuery({
    queryKey: ["upload-policy", identity],
    queryFn: async () => (await api.get<UploadPolicy>("files/policy")).data,
    staleTime: 5 * 60_000,
  });
}
export function validateUpload(
  file: File,
  policy: UploadPolicy,
  avatar = false,
) {
  const mime = file.type.split(";")[0];
  const image = policy.imageMimeTypes.includes(mime);
  const audio = policy.audioMimeTypes?.includes(mime);
  if (!image && (avatar || (!policy.videoMimeTypes.includes(mime) && !audio)))
    throw new Error(
      avatar
        ? "Choose a JPEG, PNG or WebP image."
        : "Choose a JPEG, PNG, WebP, MP4, WebM, MOV or audio file.",
    );
  if (!file.size) throw new Error("Choose a non-empty file.");
}
export function validateDocument(file: File, policy: UploadPolicy) {
  const dot = file.name.lastIndexOf(".");
  const extension = dot > 0 ? file.name.slice(dot).toLowerCase() : "";
  if (!policy.documentExtensions?.includes(extension))
    throw new Error("Choose a supported file format.");
  if (!file.size) throw new Error("Choose a non-empty file.");
}

export async function uploadFile<T>(
  path: string,
  file: File,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const form = new FormData();
  form.append("file", file);
  const response = await api.post<T>(path, form, {
    signal,
    timeout: 0,
    onUploadProgress: (event) => {
      if (event.total)
        progress(Math.min(100, Math.floor((event.loaded / event.total) * 100)));
    },
  });
  return response.data;
}
export async function discardFile(id: string) {
  await api.delete(`files/${id}`);
}
