import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSessionStore } from "@/features/auth/session-store";
import { uploadFile, useUploadPolicy, validateUpload } from "@/features/uploads/api";
import { errorMessage } from "@/shared/lib/api";
import type { Profile } from "@/shared/lib/types";
import { Button } from "@/shared/ui/button";
import { AvatarCropDialog } from "./AvatarCropDialog";
import { updateProfilePhotoCache } from "./profile-photos-api";

export function AvatarEditor({ userId }: { userId: number }) {
  const policy = useUploadPolicy();
  const identity = useSessionStore((s) => s.tokens?.sessionId);
  const cache = useQueryClient();
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  async function save(crop: File, signal: AbortSignal, reportProgress: (progress: number) => void) {
    if (useSessionStore.getState().tokens?.sessionId !== identity) {
      throw new Error("Your session changed. Choose the photo again.");
    }
    const profile = await uploadFile<Profile>("files/avatar", crop, signal, reportProgress);
    if (signal.aborted || useSessionStore.getState().tokens?.sessionId !== identity) return;
    updateProfilePhotoCache(cache, identity, userId, profile);
    toast.success("Profile photo added");
  }

  return (
    <div className="w-full max-w-sm space-y-3 text-center">
      <input
        ref={input}
        type="file"
        tabIndex={-1}
        aria-label="Choose profile photo"
        className="sr-only"
        accept={policy.data?.imageMimeTypes.join(",")}
        disabled={!policy.data}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (!chosen || !policy.data) return;
          try {
            validateUpload(chosen, policy.data, true);
            setFile(chosen);
            setError("");
          } catch (error) {
            setError(errorMessage(error));
          }
        }}
      />
      <Button ref={trigger} variant="outline" disabled={!policy.data} onClick={() => input.current?.click()}>
        Add photo
      </Button>
      <p className="text-xs text-muted-foreground">JPEG, PNG or WebP</p>
      {policy.isError && (
        <Button variant="link" onClick={() => void policy.refetch()}>
          Retry loading upload settings
        </Button>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {file && (
        <AvatarCropDialog
          file={file}
          onClose={() => setFile(undefined)}
          onSave={save}
          restoreFocus={() => trigger.current?.focus({ preventScroll: true })}
        />
      )}
    </div>
  );
}
