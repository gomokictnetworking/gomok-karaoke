"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { QueueEntryDTO } from "@gomok/shared";
import { useState } from "react";
import { queueActions } from "@/lib/queueActions";
import { ApiError } from "@/lib/api";

function timeAgo(iso: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const mins = Math.floor(seconds / 60);
  return `${mins}m ago`;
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

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-3"
    >
      {canManage && (
        <button
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none px-1 text-white/25 active:cursor-grabbing"
          aria-label="Drag to reorder"
        >
          ⠿
        </button>
      )}

      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white/70">
        {entry.position}
      </div>

      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-white">
          {entry.song.title} <span className="font-normal text-white/40">- {entry.song.artist}</span>
        </div>
        <div className="truncate text-sm text-white/50">
          {entry.singerName}
          {entry.tableLabel ? ` · ${entry.tableLabel}` : ""} · requested {timeAgo(entry.requestedAt)}
          {entry.addedManually ? " · added by operator" : ""}
        </div>
      </div>

      {canManage && (
        <div className="flex shrink-0 items-center gap-1">
          <IconButton disabled={busy || isFirst} onClick={() => run(() => queueActions.reorder(entry.id, "UP"))} label="Move up">
            ↑
          </IconButton>
          <IconButton disabled={busy || isLast} onClick={() => run(() => queueActions.reorder(entry.id, "DOWN"))} label="Move down">
            ↓
          </IconButton>
          <button
            disabled={busy || hasNowPlaying}
            onClick={() => run(() => queueActions.start(entry.id))}
            className="rounded-lg bg-(--color-gold-500) px-3 py-2 text-sm font-semibold text-black disabled:opacity-30"
            title={hasNowPlaying ? "Finish or skip the current song first" : "Start playing"}
          >
            ▶ Play
          </button>
          <IconButton disabled={busy} onClick={() => run(() => queueActions.noShow(entry.id))} label="No-show">
            🚫
          </IconButton>
          <IconButton disabled={busy} onClick={() => run(() => queueActions.remove(entry.id))} label="Remove">
            🗑
          </IconButton>
        </div>
      )}
    </li>
  );
}

function IconButton({
  children,
  onClick,
  disabled,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white/70 disabled:opacity-30"
    >
      {children}
    </button>
  );
}
