"use client";

import { useEffect, useState } from "react";
import type { QueueSnapshotDTO, PlaybackCommand } from "@gomok/shared";
import { SOCKET_EVENTS } from "@gomok/shared";
import { getSocket } from "./socket";
import { api } from "./api";

/**
 * The operator/admin view of the queue: joins the realtime "staff" room and
 * keeps a QueueSnapshotDTO in sync. A REST GET is used as the very first
 * paint (so the dashboard isn't blank while the socket handshake completes)
 * and every mutation after that flows through the server, which
 * rebroadcasts a fresh snapshot - this component never mutates its own
 * state optimistically, so a refreshed browser or a reconnect after a
 * dropped Wi-Fi always converges back to the server's truth.
 */
export function useQueue(venueId: string | null) {
  const [snapshot, setSnapshot] = useState<QueueSnapshotDTO | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!venueId) return;

    api
      .get<QueueSnapshotDTO>("/api/queue")
      .then(setSnapshot)
      .catch(() => undefined);

    const socket = getSocket();
    const join = () => socket.emit(SOCKET_EVENTS.JOIN_VENUE, { venueId, role: "operator" });
    const onSnapshot = (snap: QueueSnapshotDTO) => setSnapshot(snap);
    const onConnect = () => {
      setConnected(true);
      join();
    };
    const onDisconnect = () => setConnected(false);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on(SOCKET_EVENTS.QUEUE_SNAPSHOT, onSnapshot);
    if (socket.connected) onConnect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off(SOCKET_EVENTS.QUEUE_SNAPSHOT, onSnapshot);
    };
  }, [venueId]);

  return { snapshot, connected };
}

export function sendPlaybackCommand(command: PlaybackCommand) {
  getSocket().emit(SOCKET_EVENTS.PLAYBACK_COMMAND, command);
}

export function useLivePlaybackProgress() {
  const [progress, setProgress] = useState<{ queueEntryId: string; positionSeconds: number; durationSeconds: number | null } | null>(
    null
  );

  useEffect(() => {
    const socket = getSocket();
    const onProgress = (p: typeof progress) => setProgress(p);
    socket.on(SOCKET_EVENTS.PLAYBACK_PROGRESS, onProgress);
    return () => {
      socket.off(SOCKET_EVENTS.PLAYBACK_PROGRESS, onProgress);
    };
  }, []);

  return progress;
}
