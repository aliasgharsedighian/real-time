import { useEffect, type RefObject } from "react";

const photoPreview = "[data-chat-photo-preview]";

function hasFiles(data: DataTransfer | null) {
  return !!data && (data.types.includes("Files") || data.files.length > 0);
}

function clipboardImages(data: DataTransfer) {
  const images = Array.from(data.files).filter((file) => file.type.startsWith("image/"));
  if (images.length) return images;
  return Array.from(data.items ?? []).flatMap((item) => {
    if (item.kind !== "file" || !item.type.startsWith("image/")) return [];
    const file = item.getAsFile();
    if (!file) return [];
    return [file.type ? file : new File([file], file.name, { type: item.type, lastModified: file.lastModified })];
  });
}

export function useChatFileInput(
  room: RefObject<HTMLDivElement | null>,
  composer: RefObject<HTMLTextAreaElement | null>,
  enabled: boolean,
  onFiles: (files: File[]) => void,
) {
  useEffect(() => {
    const scope = () => room.current?.closest("main") ?? room.current;
    const canDropOn = (target: EventTarget | null) =>
      target instanceof Element &&
      (scope()?.contains(target) || !!target.closest(photoPreview));

    const dragOver = (event: DragEvent) => {
      const { dataTransfer } = event;
      if (!dataTransfer || !hasFiles(dataTransfer) || !canDropOn(event.target)) return;
      event.preventDefault();
      dataTransfer.dropEffect = enabled ? "copy" : "none";
    };

    const drop = (event: DragEvent) => {
      const { dataTransfer } = event;
      if (event.defaultPrevented || !dataTransfer || !hasFiles(dataTransfer) || !canDropOn(event.target)) return;
      event.preventDefault();
      if (enabled && dataTransfer.files.length) onFiles(Array.from(dataTransfer.files));
    };

    const paste = (event: ClipboardEvent) => {
      const { target, clipboardData } = event;
      if (!enabled || !room.current || event.defaultPrevented || !clipboardData || !(target instanceof Element)) return;
      const inPreview = !!target.closest(photoPreview);
      if (!inPreview) {
        if (target !== document.body && !scope()?.contains(target)) return;
        if (document.querySelector('[data-slot="dialog-content"][data-state="open"]')) return;
        const editor = target.closest('input, textarea, [contenteditable]:not([contenteditable="false"])');
        if (editor && editor !== composer.current) return;
      }
      const images = clipboardImages(clipboardData);
      if (!images.length) return;
      event.preventDefault();
      onFiles(images);
    };

    document.addEventListener("dragover", dragOver);
    document.addEventListener("drop", drop);
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("dragover", dragOver);
      document.removeEventListener("drop", drop);
      document.removeEventListener("paste", paste);
    };
  }, [room, composer, enabled, onFiles]);
}
