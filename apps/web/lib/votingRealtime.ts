"use client";

import { useEffect, useRef, useState } from "react";
import type { VotingRoundResultsDTO } from "@gomok/shared";
import { SOCKET_EVENTS } from "@gomok/shared";
import { getSocket } from "./socket";

/**
 * Subscribes to live voting broadcasts. Staff join the venue's staff room
 * (session cookie) and get VOTING_ROUND_UPDATED with the full live tally;
 * phones join the public room and get VOTING_ROUND_PUBLIC, whose tally the
 * server leaves empty until the round is revealed. `onReconnect` lets the
 * caller re-read state it may have missed while offline.
 */
export function useVotingUpdates(
  venueId: string | null,
  audience: "staff" | "public",
  onUpdate: (results: VotingRoundResultsDTO) => void,
  onReconnect?: () => void
) {
  const [connected, setConnected] = useState(false);
  const onUpdateRef = useRef(onUpdate);
  const onReconnectRef = useRef(onReconnect);
  onUpdateRef.current = onUpdate;
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!venueId) return;
    const socket = getSocket();
    const event = audience === "staff" ? SOCKET_EVENTS.VOTING_ROUND_UPDATED : SOCKET_EVENTS.VOTING_ROUND_PUBLIC;
    let hasConnectedBefore = socket.connected;
    const join = () => socket.emit(SOCKET_EVENTS.JOIN_VENUE, { venueId, role: audience === "staff" ? "operator" : "customer" });
    const onConnect = () => {
      setConnected(true);
      join();
      if (hasConnectedBefore) onReconnectRef.current?.();
      hasConnectedBefore = true;
    };
    const onDisconnect = () => setConnected(false);
    const handler = (r: VotingRoundResultsDTO) => onUpdateRef.current(r);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on(event, handler);
    if (socket.connected) {
      setConnected(true);
      join();
    }
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off(event, handler);
    };
  }, [venueId, audience]);

  return { connected };
}
