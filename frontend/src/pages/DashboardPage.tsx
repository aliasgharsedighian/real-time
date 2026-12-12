import { Brand } from "@/shared/components/Brand";

export default function DashboardPage() {
  return (
    <div className="grid flex-1 place-content-center justify-items-center gap-4 bg-[radial-gradient(ellipse_at_center,var(--brand-halo),transparent_65%)] p-6 text-center">
      <div className="inbox-artwork grid place-items-center">
        <Brand variant="icon" className="size-16 rounded-2xl ring-1 ring-primary/20 dark:md:invisible" />
      </div>
      <p className="rounded-full border border-border bg-card/80 px-4 py-2 text-sm text-muted-foreground">
        Select a chat to start messaging
      </p>
    </div>
  );
}
