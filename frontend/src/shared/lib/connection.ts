import { createContext, useContext } from "react";
import { isConnectionError } from "./api";

export type HttpConnection = "available" | "internet" | "server";
export const HttpConnectionContext = createContext<HttpConnection>("available");

export function useConnectionWait(error: unknown) {
  const connection = useContext(HttpConnectionContext);
  return isConnectionError(error, connection !== "available");
}
