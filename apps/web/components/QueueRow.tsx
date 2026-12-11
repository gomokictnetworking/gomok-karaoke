"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { QueueEntryDTO } from "@gomok/shared";
import { useState } from "react";
import { queueActions } from "@/lib/queueActions";
import PerformanceControls, { versionSummary } from "./operator/PerformanceControls";
import { Badge, SmallButton, errorMessage } from "./operator/ui";

function timeAgo(iso: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m ago`;
}

function waitLabel(seconds: number | null): string | null {
  if (seconds === null) return null;
  if (seconds < 60) return "up now";
  return `~${Math.round(seconds / 60)} min`;
}

export default function QueueRow({
  entry,
  isFirst,
  isLast,
  canManage,
  hasNowPlaying,
  onError,
}: {
  entry: QueueEntryDTO;
  isFirst: boolean;
  isLast: boolean;
  canManage: boolean;
  hasNowPlaying: boolean;
  onError: (message: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const calling = entry.calledAt !== null;

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
    zIndex: isDragging ? 10 : undefined,
  };

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const tweaks: string[] = [];
  if (entry.keyShiftSemitones !== 0) tweaks.push(`key ${entry.keyShiftSemitones > 0 ? "+" : ""}${entry.keyShiftSemitones}`);
  if (entry.tempoPercent !== 100) tweaks.push(`${entry.tempoPercent}% tempo`);
  if (entry.guideVocalEnabled) tweaks.push("guide vocal");

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`group relative rounded-xl border transition-colors duration-150 ${
        calling
          ? "border-(--color-gold-500)/50 bg-(--color-gold-500)/[0.07]"
          : entry.isRotationSuggested
            ? "border-(--color-gold-500)/25 bg-white/[0.04]"
            : "border-white/[0.08] bg-white/[0.03] hover:border-white/15"
      } ${entry.rotationHold ? "opacity-60" : ""}`}
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        {canManage && (
          <button
            {...attributes}
            {...listeners}
            className="cursor-grab touch-none px-0.5 text-white/20 transition-colors hover:text-white/50 active:cursor-grabbing"
            aria-label="Drag to reorder"
          >
            ⠿
          </button>
        )}

        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
            isFirst ? "bg-(--color-gold-500) text-black" : "bg-white/[0.07] text-white/60"
          }`}
        >
          {entry.position}
        </div>

        <button className="min-w-0 flex-1 text-left" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          <div className="flex items-center gap-2">
            <span className="truncate font-medium tracking-tight text-white">{entry.song.title}</span>
            <span className="hidden truncate text-sm text-white/35 sm:inline">{entry.song.artist}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-white/45">
            <span className="font-medium text-white/80">{entry.singerName}</span>
            {entry.participantNames.length > 0 && <span>+ {entry.participantNames.join(", ")}</span>}
            {entry.tableLabel && <span>· {entry.tableLabel}</span>}
            <span>· {timeAgo(entry.requestedAt)}</span>
            {waitLabel(entry.estimatedWaitSeconds) && <span>· {waitLabel(entry.estimatedWaitSeconds)}</span>}
            {calling && <Badge tone="gold">Calling to stage</Badge>}
            {entry.isRotationSuggested && <Badge tone="gold">Suggested next</Badge>}
            {entry.isFirstTimeSinger && <Badge>First time</Badge>}
            {entry.rotationHold && <Badge>On hold</Badge>}
            {entry.requestType !== "SOLO" && <Badge>{entry.requestType}</Badge>}
            {entry.stationName && <Badge>{entry.stationName}</Badge>}
            {entry.addedManually && <Badge>Added by staff</Badge>}
            {entry.privateNote && <Badge tone="gold">Note</Badge>}
            {tweaks.length > 0 && <span className="text-(--color-gold-400)/80">· {tweaks.join(" · ")}</span>}
          </div>
        </button>

        {canManage && (
          <div className="flex shrink-0 items-center gap-1">
            <SmallButton
              disabled={busy}
              onClick={() => run(() => (calling ? queueActions.cancelCall(entry.id) : queueActions.callSinger(entry.id)))}
              title={calling ? "Cancel the stage call" : "Call this singer to the stage (shows on the TV)"}
              className="hidden md:inline-flex"
            >
              {calling ? "Cancel call" : "Call"}
            </SmallButton>
            <SmallButton disabled={busy || isFirst} onClick={() => run(() => queueActions.reorder(entry.id, "UP"))} title="Move up">
              ↑
            </SmallButton>
            <SmallButton disabled={busy || isLast} onClick={() => run(() => queueActions.reorder(entry.id, "DOWN"))} title="Move down">
              ↓
            </SmallButton>
            <SmallButton
              variant="gold"
              disabled={busy || hasNowPlaying}
              onClick={() => run(() => queueActions.start(entry.id))}
              title={hasNowPlaying ? "Finish or skip the current song first" : "Start playing"}
            >
              ▶ Play
            </SmallButton>
            <SmallButton onClick={() => setExpanded((v) => !v)} title={expanded ? "Hide details" : "Details and more actions"}>
              {expanded ? "▴" : "▾"}
            </SmallButton>
          </div>
        )}
      </div>

      {expanded && (
        <div className="border-t border-white/[0.06] px-3 pb-3 pt-3">
          <div className="mb-3 grid gap-x-6 gap-y-1 text-xs text-white/50 sm:grid-cols-2">
            <Detail label="Song">
              {entry.song.title} · {entry.song.artist}
            </Detail>
            <Detail label="Version">{versionSummary(entry.songVersion)}</Detail>
            <Detail label="Request">
              {entry.requestType.toLowerCase()}
              {entry.participantNames.length > 0 ? ` with ${entry.participantNames.join(", ")}` : ""}
            </Detail>
            <Detail label="Source">{entry.stationName ? `Request station “${entry.stationName}”` : entry.addedManually ? "Added by staff" : "Customer phone"}</Detail>
            {(entry.requestedKeyOffsetSemitones !== 0 || entry.requestedTempoPercent !== 100) && (
              <Detail label="Asked for">
                key {entry.requestedKeyOffsetSemitones > 0 ? "+" : ""}
                {entry.requestedKeyOffsetSemitones}, tempo {entry.requestedTempoPercent}%
              </Detail>
            )}
            <Detail label="Requested">{new Date(entry.requestedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Detail>
          </div>
          {entry.privateNote && (
            <div className="mb-3 rounded-lg border border-(--color-gold-500)/15 bg-(--color-gold-500)/[0.05] px-3 py-2 text-sm italic text-white/70">
              “{entry.privateNote}”
            </div>
          )}

          {canManage && (
            <>
              <PerformanceControls entry={entry} onError={onError} compact />
              <div className="mt-3 flex flex-wrap gap-1.5">
                <SmallButton
                  disabled={busy}
                  onClick={() => run(() => (calling ? queueActions.cancelCall(entry.id) : queueActions.callSinger(entry.id)))}
                  className="md:hidden"
                >
                  {calling ? "Cancel call" : "Call to stage"}
                </SmallButton>
                <SmallButton
                  disabled={busy}
                  onClick={() => run(() => (entry.rotationHold ? queueActions.releaseHold(entry.id) : queueActions.hold(entry.id)))}
                  title="Held singers stay in the queue but are left out of the rotation suggestion"
                >
                  {entry.rotationHold ? "Release hold" : "Hold in rotation"}
                </SmallButton>
                <SmallButton disabled={busy} onClick={() => run(() => queueActions.skip(entry.id))}>
                  Skip
                </SmallButton>
                <SmallButton disabled={busy} onClick={() => run(() => queueActions.noShow(entry.id))}>
                  No-show
                </SmallButton>
                <SmallButton variant="danger" disabled={busy} onClick={() => run(() => queueActions.remove(entry.id))}>
                  Remove
                </SmallButton>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 truncate">
      <span className="w-20 shrink-0 text-white/30">{label}</span>
      <span className="truncate text-white/65">{children}</span>
    </div>
  );
}
