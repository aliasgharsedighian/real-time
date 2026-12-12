"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import type { ApiRequest } from "./admin-api";
import { date, ErrorMessage, Field, Form, inputStyle, Loading, Panel, useAdminQuery } from "./admin-ui";
import { AnimationPreview } from "./animation-preview";

type PublishedAnimation = { id: string; kind: "STICKER" | "GIF"; catalogName: string; createdAt: string };
const maxFileBytes = 8 * 1024 * 1024;

export function AnimationsPage({ api }: { api: ApiRequest }) {
  const catalog = useAdminQuery<PublishedAnimation[]>(api, "animations");
  const cache = useQueryClient();
  const [kind, setKind] = useState<"sticker" | "gif">("sticker");
  const [removing, setRemoving] = useState<string>();
  const [removeError, setRemoveError] = useState<unknown>();
  const [status, setStatus] = useState("");

  async function publish(data: FormData) {
    const file = data.get("file");
    if (!(file instanceof File) || !file.size) throw new Error("Choose a file to publish.");
    if (file.size > maxFileBytes) throw new Error("Choose a file up to 8 MiB.");
    const upload = new FormData();
    upload.append("file", file);
    await api("animations/upload/" + kind, "POST", upload);
    setKind("sticker");
  }

  async function unpublish(animation: PublishedAnimation) {
    setRemoving(animation.id);
    setStatus("");
    setRemoveError(null);
    try {
      await api("animations/" + animation.id, "DELETE");
      await cache.invalidateQueries({ queryKey: ["admin", "animations"] });
      setStatus(`${animation.catalogName} removed from the public picker.`);
    } catch (error) {
      setRemoveError(error);
    } finally {
      setRemoving(undefined);
    }
  }

  return <div className="grid gap-4">
    <Panel title="Publish to the chat picker">
      <Form label="Publish" submit={publish} reset>
        <Field label="Type">
          <select className={inputStyle} value={kind}
            onChange={(event) => setKind(event.target.value === "gif" ? "gif" : "sticker")}>
            <option value="sticker">Sticker</option>
            <option value="gif">GIF</option>
          </select>
        </Field>
        <Field label="File">
          <input key={kind} name="file" type="file" required className={inputStyle}
            accept={kind === "sticker" ? ".tgs,.webm,.webp" : ".gif,.mp4,.webm"} />
        </Field>
        <p className="text-sm text-muted-foreground">
          {kind === "sticker" ? "TGS, WebM or WebP up to 6 seconds." : "GIF, MP4 or WebM up to 15 seconds."}
          {" "}Maximum file size is 8 MiB. Published files are available to everyone in chat.
        </p>
      </Form>
    </Panel>
    <Panel title="Published stickers & GIFs">
      <Loading pending={catalog.isPending} />
      <ErrorMessage error={catalog.error} />
      <ErrorMessage error={removeError} />
      {status && <p role="status" className="mb-2 text-sm">{status}</p>}
      {catalog.data?.length === 0 && <p className="text-sm text-muted-foreground">No files published yet.</p>}
      {!!catalog.data?.length && <ul className="divide-y">
        {catalog.data.map((animation) => (
          <li key={animation.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <AnimationPreview id={animation.id} />
              <div className="min-w-0">
                <p className="break-all font-medium">{animation.catalogName}</p>
                <p className="text-sm text-muted-foreground">
                  {animation.kind === "STICKER" ? "Sticker" : "GIF"} · {date(animation.createdAt)}
                </p>
              </div>
            </div>
            <Button type="button" variant="outline" aria-label={`Unpublish ${animation.catalogName}`}
              disabled={!!removing} onClick={() => void unpublish(animation)}>
              {removing === animation.id ? "Unpublishing…" : "Unpublish"}
            </Button>
          </li>
        ))}
      </ul>}
    </Panel>
  </div>;
}
