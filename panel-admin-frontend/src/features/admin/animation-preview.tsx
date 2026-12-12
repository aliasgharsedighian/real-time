"use client";

import Image from "next/image";
import { ImageOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AnimationItem } from "lottie-web";

export function AnimationPreview({ id }: { id: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [image, setImage] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const target = canvas.current;
    const element = frame.current;
    if (!target || !element) return;

    const request = new AbortController();
    let player: AnimationItem | undefined;
    let imageUrl: string | undefined;
    let observer: IntersectionObserver | undefined;
    const fail = () => {
      if (!request.signal.aborted) setFailed(true);
    };

    async function load() {
      try {
        const response = await fetch(`/api/admin/animations/${id}/preview`, { signal: request.signal });
        if (!response.ok) throw new Error("Preview unavailable");
        const file = await response.blob();
        if (file.type === "image/png") {
          if (request.signal.aborted) return;
          imageUrl = URL.createObjectURL(file);
          setImage(imageUrl);
          return;
        }
        if (file.type !== "application/x-tgsticker") throw new Error("Unsupported preview");
        const [animationData, { default: lottie }] = await Promise.all([
          new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).json(),
          import("lottie-web/build/player/lottie_light_canvas.js"),
        ]);
        if (request.signal.aborted) return;
        const preview = lottie.loadAnimation({
          container: target!,
          renderer: "canvas",
          animationData,
          autoplay: false,
          loop: false,
        });
        player = preview;
        preview.addEventListener("DOMLoaded", () => preview.goToAndStop(Math.floor(preview.totalFrames / 3), true));
        preview.addEventListener("data_failed", fail);
        preview.addEventListener("error", fail);
      } catch {
        fail();
      }
    }

    if (typeof IntersectionObserver === "undefined") {
      void load();
    } else {
      observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer?.disconnect();
        void load();
      }, { rootMargin: "160px" });
      observer.observe(element);
    }
    return () => {
      observer?.disconnect();
      request.abort();
      player?.destroy();
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [id]);

  return <div ref={frame} data-animation-preview className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border bg-background/70">
    <div ref={canvas} aria-hidden="true" className={failed || image ? "hidden" : "size-full"} />
    {failed ? <span title="Preview unavailable"><ImageOff aria-hidden className="size-5 text-muted-foreground" /></span>
      : image && <Image src={image} alt="" fill unoptimized className="object-contain" onError={() => setFailed(true)} />}
  </div>;
}
