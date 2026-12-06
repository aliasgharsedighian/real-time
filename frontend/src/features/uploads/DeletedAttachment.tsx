import { isAxiosError } from "axios";
import { FileX2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import type { MediaFile } from "./api";

const labels = {
  IMAGE: "Photo deleted",
  VIDEO: "Video deleted",
  AUDIO: "Voice message deleted",
  MUSIC: "Music deleted",
  DOCUMENT: "File deleted",
};

export function isDeletedAttachment(error: unknown) {
  return isAxiosError(error) && error.response?.status === 410;
}

export function DeletedAttachment({ file, className }: { file: MediaFile; className?: string }) {
  return (
    <div className={cn(
      "flex min-w-0 max-w-full items-center gap-2 rounded-xl border border-dashed border-border bg-muted/75 px-3 py-2 text-muted-foreground",
      className,
    )}>
      <FileX2 aria-hidden="true" className="size-4 shrink-0" />
      <div className="min-w-0">
        <p className="text-xs font-medium">{labels[file.kind]}</p>
        {file.title && <p className="truncate text-xs" dir="auto" title={file.title}>{file.title}</p>}
      </div>
    </div>
  );
}
