"use client";

import { useState } from "react";
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import type { AuthUser } from "@/lib/useAuth";
import { useVenue } from "@/lib/useVenue";
import { useQueue } from "@/lib/useQueue";
import { queueActions } from "@/lib/queueActions";
import { ApiError } from "@/lib/api";
import NowPlayingPanel from "./NowPlayingPanel";
import QueueRow from "./QueueRow";
import AddSongModal from "./AddSongModal";

const MANAGE_ROLES = new Set(["OPERATOR", "VENUE_ADMIN", "SUPER_ADMIN"]);

export default function OperatorDashboard({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const { venue } = useVenue();
  const { snapshot, connected } = useQueue(venue?.id ?? null);
  const [showAddSong, setShowAddSong] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canManage = MANAGE_ROLES.has(user.roleKey);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id || !snapshot) return;
    const ids = snapshot.pending.map((e) => e.id);
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex === -1 || newIndex === -1) return;
    arrayMove(ids, oldIndex, newIndex); // purely for a snappy feel; the server snapshot is what actually re-renders the list
    try {
      await queueActions.move(String(active.id), newIndex);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reorder");
    }
  }

  return (
    <div className="min-h-screen bg-(--color-ink-950) p-4 lg:p-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">{venue?.name ?? "GOMOK Karaoke"} - Operator Station</h1>
          <div className="flex items-center gap-2 text-xs text-white/40">
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-emerald-400" : "bg-rose-400"}`} />
            {connected ? "Live" : "Reconnecting…"} · signed in as {user.email} ({user.roleKey})
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canManage && (
            <button
              onClick={() => setShowAddSong(true)}
              className="rounded-xl bg-(--color-gold-500) px-4 py-2.5 text-sm font-semibold text-black"
            >
              + Add Song
            </button>
          )}
          <a href="/admin" className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/70">
            Admin
          </a>
          <button onClick={onSignOut} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/70">
            Sign out
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-300">
          {error}
          <button onClick={() => setError(null)} className="text-rose-300/60">
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <NowPlayingPanel nowPlaying={snapshot?.nowPlaying ?? null} canManage={canManage} onError={setError} />

        <div className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-white">Queue ({snapshot?.pending.length ?? 0})</h2>
          </div>

          {!snapshot || snapshot.pending.length === 0 ? (
            <p className="py-8 text-center text-sm text-white/30">No one in the queue yet.</p>
          ) : (
            <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
              <SortableContext items={snapshot.pending.map((e) => e.id)} strategy={verticalListSortingStrategy}>
                <ul className="flex-1 space-y-2 overflow-y-auto">
                  {snapshot.pending.map((entry, idx) => (
                    <QueueRow
                      key={entry.id}
                      entry={entry}
                      isFirst={idx === 0}
                      isLast={idx === snapshot.pending.length - 1}
                      canManage={canManage}
                      hasNowPlaying={!!snapshot.nowPlaying}
                      onError={setError}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          )}
        </div>
      </div>

      {snapshot && snapshot.history.length > 0 && (
        <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <h2 className="mb-3 font-semibold text-white">Recent History</h2>
          <ul className="space-y-1">
            {snapshot.history.slice(0, 8).map((h) => (
              <li key={h.id} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm">
                <span className="truncate text-white/60">
                  <StatusBadge status={h.status} /> {h.song.title} - {h.singerName}
                </span>
                {canManage && (
                  <button
                    onClick={() => queueActions.replay(h.id).catch((err) => setError(err instanceof ApiError ? err.message : "Failed"))}
                    className="shrink-0 text-xs text-(--color-gold-400) underline underline-offset-2"
                  >
                    Replay
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {showAddSong && <AddSongModal onClose={() => setShowAddSong(false)} />}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    COMPLETED: "text-emerald-400",
    SKIPPED: "text-amber-400",
    NO_SHOW: "text-rose-400",
    REMOVED: "text-white/30",
  };
  return <span className={`mr-1 text-xs ${colors[status] ?? "text-white/40"}`}>[{status}]</span>;
}
