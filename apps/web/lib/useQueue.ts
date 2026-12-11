"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { QueueSnapshotDTO, PlaybackCommand, PendingApprovalDTO, QueueEntryDTO, PlaybackProgressPayload } from "@gomok/shared";
import { SOCKET_EVENTS } from "@gomok/shared";
import { getSocket } from "./socket";
import { api, ApiError } from "./api";

export interface QueueEventHandlers {
  /** A request is waiting for an operator decision (MANUAL/HYBRID acceptance rules). */
  onApprovalNeeded?: (approval: PendingApprovalDTO) => void;
  /** A brand-new request landed straight in the queue. */
  onRequestCreated?: (entry: QueueEntryDTO) => void;
}

/**
 * The operator/admin view of the queue: joins the realtime "staff" room and
 * keeps a QueueSnapshotDTO in sync. A REST GET is used as the very first
 * paint (so the dashboard isn't blank while the socket handshake completes)
 * and every mutation after that flows through the server, which
 * rebroadcasts a fresh snapshot - this component never mutates its own
 * state optimistically, so a refreshed browser or a reconnect after a
 * dropped Wi-Fi always converges back to the server's truth.
 */
export function useQueue(venueId: string | null, handlers: QueueEventHandlers = {}) {
  const [snapshot, setSnapshot] = useState<QueueSnapshotDTO | null>(null);
  const [connected, setConnected] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [joinDenied, setJoinDenied] = useState<string | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!venueId) return;

    api
      .get<QueueSnapshotDTO>("/api/queue")
      .then((snap) => {
        setSnapshot(snap);
        setLoadError(null);
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : "Could not load the queue"));

    const socket = getSocket();
    const join = () => socket.emit(SOCKET_EVENTS.JOIN_VENUE, { venueId, role: "operator" });
    const onSnapshot = (snap: QueueSnapshotDTO) => {
      setSnapshot(snap);
      setLoadError(null);
      setJoinDenied(null);
    };
    const onConnect = () => {
      setConnected(true);
      join();
    };
    const onDisconnect = () => setConnected(false);
    const onDenied = (p: { reason?: string }) => setJoinDenied(p?.reason ?? "Live updates were refused");
    const onApproval = (a: PendingApprovalDTO) => handlersRef.current.onApprovalNeeded?.(a);
    const onCreated = (e: QueueEntryDTO) => handlersRef.current.onRequestCreated?.(e);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on(SOCKET_EVENTS.QUEUE_SNAPSHOT, onSnapshot);
    socket.on(SOCKET_EVENTS.JOIN_DENIED, onDenied);
    socket.on(SOCKET_EVENTS.APPROVAL_NEEDED, onApproval);
    socket.on(SOCKET_EVENTS.REQUEST_CREATED, onCreated);
    if (socket.connected) onConnect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off(SOCKET_EVENTS.QUEUE_SNAPSHOT, onSnapshot);
      socket.off(SOCKET_EVENTS.JOIN_DENIED, onDenied);
      socket.off(SOCKET_EVENTS.APPROVAL_NEEDED, onApproval);
      socket.off(SOCKET_EVENTS.REQUEST_CREATED, onCreated);
    };
  }, [venueId]);

  /** Re-read the snapshot over REST (for changes the server doesn't broadcast, e.g. a rotation-mode switch). */
  const refresh = useCallback(() => {
    api
      .get<QueueSnapshotDTO>("/api/queue")
      .then(setSnapshot)
      .catch(() => undefined);
  }, []);

  return { snapshot, connected, loadError, joinDenied, refresh };
}

export function sendPlaybackCommand(command: PlaybackCommand) {
  getSocket().emit(SOCKET_EVENTS.PLAYBACK_COMMAND, command);
}

/** Live position ticks from the paired display, plus when the last one arrived (to tell if the TV is alive). */
export function useLivePlaybackProgress() {
  const [progress, setProgress] = useState<(PlaybackProgressPayload & { receivedAt: number }) | null>(null);

  useEffect(() => {
    const socket = getSocket();
    const onProgress = (p: PlaybackProgressPayload) => setProgress({ ...p, receivedAt: Date.now() });
    socket.on(SOCKET_EVENTS.PLAYBACK_PROGRESS, onProgress);
    return () => {
      socket.off(SOCKET_EVENTS.PLAYBACK_PROGRESS, onProgress);
    };
  }, []);

  return progress;
}
