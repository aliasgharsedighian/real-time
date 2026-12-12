import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSessionStore } from "@/features/auth/session-store";
import type { MediaFile } from "@/features/uploads/api";
import { PhotoGallery } from "@/features/uploads/PhotoGallery";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { errorMessage } from "@/shared/lib/api";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/dialog";
import { deleteProfilePhoto, getProfilePhotos, profilePhotosKey, updateProfilePhotoCache } from "./profile-photos-api";

export function ProfilePhotoAvatar({
  userId,
  avatarId,
  name,
  className,
  deleted,
  canDelete,
}: {
  userId: number;
  avatarId?: string | null;
  name: string;
  className?: string;
  deleted?: boolean;
  canDelete?: boolean;
}) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const cache = useQueryClient();
  const [trigger, setTrigger] = useState<HTMLButtonElement>();
  const queryKey = profilePhotosKey(identity, userId);
  const photos = useQuery({
    queryKey,
    queryFn: ({ signal }) => getProfilePhotos(userId, signal),
    enabled: !!trigger && !!identity,
    retry: false,
  });
  const items = photos.data;
  const avatar = <IdentityAvatar avatarId={avatarId} name={name} deleted={deleted} className={className} />;
  const close = () => setTrigger(undefined);

  async function remove(file: MediaFile) {
    const profile = await deleteProfilePhoto(file.id);
    if (useSessionStore.getState().tokens?.sessionId !== identity) return;
    await cache.cancelQueries({ queryKey });
    cache.setQueryData<MediaFile[]>(queryKey, (old) => old?.filter(({ id }) => id !== file.id));
    if (!cache.getQueryData<MediaFile[]>(queryKey)?.length) close();
    updateProfilePhotoCache(cache, identity, userId, profile);
    toast.success("Profile photo deleted");
  }

  return (
    <>
      {avatarId && !deleted ? (
        <button
          type="button"
          className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label="View profile photos"
          onClick={(event) => setTrigger(event.currentTarget)}
        >
          {avatar}
        </button>
      ) : avatar}
      {trigger && (items?.length ? (
        <PhotoGallery
          photos={items}
          initialIndex={Math.max(0, items.findIndex(({ id }) => id === avatarId))}
          trigger={trigger}
          onClose={close}
          onDelete={canDelete ? remove : undefined}
        />
      ) : (
        <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
          <DialogContent
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (trigger.isConnected) trigger.focus({ preventScroll: true });
            }}
          >
            <DialogTitle>Profile photos</DialogTitle>
            {photos.isError ? (
              <div role="alert" className="text-sm">
                {errorMessage(photos.error)}
                <Button variant="link" onClick={() => void photos.refetch()}>Retry</Button>
              </div>
            ) : photos.isPending ? (
              <p role="status" className="text-sm">Loading photos…</p>
            ) : (
              <p className="text-sm">No profile photos available.</p>
            )}
          </DialogContent>
        </Dialog>
      ))}
    </>
  );
}
