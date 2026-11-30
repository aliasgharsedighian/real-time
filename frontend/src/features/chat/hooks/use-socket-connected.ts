import { useSyncExternalStore } from "react";
import { getSocket } from "../socket";

function subscribe(listener: () => void) {
  const socket = getSocket();
  socket.on("connect", listener);
  socket.on("disconnect", listener);
  return () => {
    socket.off("connect", listener);
    socket.off("disconnect", listener);
  };
}

export function useSocketConnected() {
  return useSyncExternalStore(subscribe, () => getSocket().connected);
}
