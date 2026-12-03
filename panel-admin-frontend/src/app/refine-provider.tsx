"use client";

import { Refine } from "@refinedev/core";
import routerProvider from "@refinedev/nextjs-router";
import type { ReactNode } from "react";

export function RefineProvider({ children }: { children: ReactNode }) {
  return (
    <Refine routerProvider={routerProvider} options={{ disableTelemetry: true }}>
      {children}
    </Refine>
  );
}
