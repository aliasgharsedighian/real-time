import { Card, CardDescription, CardHeader } from "@/components/ui/card";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center px-6 py-12">
      <Card className="w-full">
        <CardHeader>
          <h1 className="text-2xl font-semibold tracking-tight">Batgram Admin Panel</h1>
          <CardDescription>The admin panel is being set up.</CardDescription>
        </CardHeader>
      </Card>
    </main>
  );
}
