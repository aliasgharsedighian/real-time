import { useId, useState } from "react";
import { Globe2, LockKeyhole } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import type { ChannelSettings } from "../channel-api";

export function ChannelSettingsForm({
  initial = { name: "", description: "", visibility: "PRIVATE" },
  pending,
  onSubmit,
  onBack,
  submitLabel,
}: {
  initial?: ChannelSettings;
  pending: boolean;
  onSubmit: (settings: ChannelSettings) => void;
  onBack?: () => void;
  submitLabel: string;
}) {
  const id = useId();
  const [settings, setSettings] = useState(initial);
  return (
    <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      if (settings.name.trim() && !pending) onSubmit({ ...settings, name: settings.name.trim() });
    }}>
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Channel name</Label>
        <Input id={`${id}-name`} required maxLength={100} dir="auto" disabled={pending}
          value={settings.name} onChange={(event) => setSettings({ ...settings, name: event.target.value })} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-description`}>Description</Label>
        <textarea id={`${id}-description`} maxLength={500} rows={3} dir="auto" disabled={pending}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm focus-visible:outline-ring"
          value={settings.description} onChange={(event) => setSettings({ ...settings, description: event.target.value })} />
      </div>
      <fieldset className="space-y-2" disabled={pending}>
        <legend className="mb-2 text-sm font-medium">Channel visibility</legend>
        {([
          ["PRIVATE", LockKeyhole, "Private", "Owners and admins add subscribers."],
          ["PUBLIC", Globe2, "Public", "Anyone with the invite link can join."],
        ] as const).map(([visibility, Icon, title, detail]) => (
          <label key={visibility} className="flex cursor-pointer items-center gap-3 rounded-xl border p-3 has-[:checked]:border-brand">
            <Icon className="size-5 shrink-0 text-brand" />
            <span className="flex-1"><span className="block text-sm font-medium">{title}</span>
              <span className="block text-xs text-muted-foreground">{detail}</span></span>
            <input type="radio" name={id} checked={settings.visibility === visibility}
              onChange={() => setSettings({ ...settings, visibility })} />
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2">
        {onBack && <Button type="button" variant="outline" disabled={pending} onClick={onBack}>Back</Button>}
        <Button type="submit" className="flex-1" disabled={pending || !settings.name.trim()}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
