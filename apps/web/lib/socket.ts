"use client";

import { io, Socket } from "socket.io-client";
import { getApiBase } from "./apiBase";

let socket: Socket | null = null;

/** One shared Socket.IO connection per browser tab, reused across every hook that needs it. */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(getApiBase(), {
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  }
  return socket;
}
