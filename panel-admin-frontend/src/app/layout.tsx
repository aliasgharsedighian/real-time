import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { RefineProvider } from "./refine-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Batgram Admin Panel",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <Suspense>
          <RefineProvider>{children}</RefineProvider>
        </Suspense>
      </body>
    </html>
  );
}
