"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DisplaySnapshotDTO, PlaybackCommand, PlaybackProgressPayload, VotingRoundResultsDTO } from "@gomok/shared";
import { SOCKET_EVENTS } from "@gomok/shared";
import { api } from "./api";
import { getSocket } from "./socket";

const TOKEN_KEY = "gomok:displayToken";
/** While the socket is down, re-read the snapshot over REST this often so the TV never shows stale state for long. */
const OFFLINE_POLL_MS = 15_000;

export function readStoredDisplayToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeDisplayToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode - the URL token still works for this session */
  }
}

export type DisplayLinkStatus = "connecting" | "live" | "offline" | "denied";

export interface DisplayVotingState {
  results: VotingRoundResultsDTO;
  competitionName: string | null;
  /** Local time this state arrived - the reveal screen times itself out from here. */
  receivedAt: number;
}

/**
 * The TV's single source of truth. Hydrates from GET /api/display (public),
 * then joins the venue's display room with its pairing token; every
 * DISPLAY_SNAPSHOT replaces the whole state, so a refresh or a dropped
 * Wi-Fi connection always converges back to the server's truth. Transport
 * commands are handed to whichever player is mounted via `setCommandHandler`.
 */
export function useDisplayFeed(venueId: string | null, token: string | null) {
  const [snapshot, setSnapshot] = useState<DisplaySnapshotDTO | null>(null);
  const [status, setStatus] = useState<DisplayLinkStatus>("connecting");
  const [deniedReason, setDeniedReason] = useState<string | null>(null);
  const [voting, setVoting] = useState<DisplayVotingState | null>(null);
  /** serverTime - localTime, so countdowns line up with the server's clock. */
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const commandHandler = useRef<((c: PlaybackCommand) => void) | null>(null);
  const competitionNameRef = useRef<string | null>(null);

  const applySnapshot = useCallback((snap: DisplaySnapshotDTO) => {
    setSnapshot(snap);
    setClockOffsetMs(new Date(snap.serverTime).getTime() - Date.now());
  }, []);

  const loadVoting = useCallback(() => {
    api
      .get<{ results: VotingRoundResultsDTO | null; competitionName: string | null }>("/api/voting/public/current-round")
      .then((r) => {
        competitionNameRef.current = r.competitionName;
        // A reveal is a live moment: after a TV refresh, an already-revealed round isn't replayed.
        const alreadyRevealed = r.results?.round.status === "REVEALED";
        setVoting((prev) =>
          r.results
            ? {
                results: r.results,
                competitionName: r.competitionName,
                receivedAt:
                  prev?.results.round.id === r.results.round.id && prev.results.round.status === r.results.round.status
                    ? prev.receivedAt
                    : alreadyRevealed
                      ? 0
                      : Date.now(),
              }
            : null
        );
      })
      .catch(() => undefined);
  }, []);

  const loadSnapshot = useCallback(() => {
    api
      .get<DisplaySnapshotDTO>("/api/display")
      .then(applySnapshot)
      .catch(() => undefined);
  }, [applySnapshot]);

  useEffect(() => {
    if (!venueId) return;
    loadSnapshot();
    loadVoting();
    if (!token) {
      setStatus("denied");
      return;
    }

    const socket = getSocket();
    const join = () => socket.emit(SOCKET_EVENTS.JOIN_VENUE, { venueId, role: "display", displayToken: token });
    const onConnect = () => {
      setStatus("connecting");
      join();
      loadVoting();
    };
    const onDisconnect = () => setStatus((s) => (s === "denied" ? s : "offline"));
    const onSnapshot = (snap: DisplaySnapshotDTO) => {
      applySnapshot(snap);
      setStatus("live");
      setDeniedReason(null);
    };
    const onDenied = (p: { reason?: string }) => {
      setStatus("denied");
      setDeniedReason(p?.reason ?? "This display isn't paired.");
    };
    const onCommand = (c: PlaybackCommand) => commandHandler.current?.(c);
    const onVoting = (results: VotingRoundResultsDTO) => {
      setVoting((prev) => {
        const sameRound = prev?.results.round.id === results.round.id;
        if (!sameRound) loadVoting(); // new round: fetch it so we learn the competition name
        return {
          results,
          competitionName: sameRound ? prev!.competitionName : competitionNameRef.current,
          // Keep the original arrival time for repeated broadcasts of an already-revealed round.
          receivedAt: sameRound && prev!.results.round.status === results.round.status ? prev!.receivedAt : Date.now(),
        };
      });
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on(SOCKET_EVENTS.DISPLAY_SNAPSHOT, onSnapshot);
    socket.on(SOCKET_EVENTS.JOIN_DENIED, onDenied);
    socket.on(SOCKET_EVENTS.PLAYBACK_COMMAND, onCommand);
    socket.on(SOCKET_EVENTS.VOTING_ROUND_PUBLIC, onVoting);
    if (socket.connected) onConnect();
    else socket.connect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off(SOCKET_EVENTS.DISPLAY_SNAPSHOT, onSnapshot);
      socket.off(SOCKET_EVENTS.JOIN_DENIED, onDenied);
      socket.off(SOCKET_EVENTS.PLAYBACK_COMMAND, onCommand);
      socket.off(SOCKET_EVENTS.VOTING_ROUND_PUBLIC, onVoting);
    };
  }, [venueId, token, applySnapshot, loadSnapshot, loadVoting]);

  // Belt and braces for an unattended screen: poll while the realtime link is down.
  useEffect(() => {
    if (status !== "offline") return;
    const t = setInterval(() => {
      loadSnapshot();
      loadVoting();
    }, OFFLINE_POLL_MS);
    return () => clearInterval(t);
  }, [status, loadSnapshot, loadVoting]);

  const setCommandHandler = useCallback((fn: ((c: PlaybackCommand) => void) | null) => {
    commandHandler.current = fn;
  }, []);

  const emitProgress = useCallback((p: PlaybackProgressPayload) => {
    const socket = getSocket();
    if (socket.connected) socket.emit(SOCKET_EVENTS.PLAYBACK_PROGRESS, p);
  }, []);

  return { snapshot, status, deniedReason, voting, clockOffsetMs, setCommandHandler, emitProgress };
}
