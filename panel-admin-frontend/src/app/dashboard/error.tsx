"use client";

import { Button } from "@/components/ui/button";

export default function DashboardError({ reset }: { reset: () => void }) {
  return <main className="grid justify-items-start gap-4 p-6">
    <h1 className="text-xl font-semibold">Dashboard unavailable</h1>
    <p className="text-muted-foreground">The staff session could not be checked. Try again when the backend is available.</p>
    <Button onClick={reset}>Try again</Button>
  </main>;
}
