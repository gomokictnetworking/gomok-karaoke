"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { PendingApprovalDTO } from "@gomok/shared";
import type { AuthUser } from "@/lib/useAuth";
import { useVenue } from "@/lib/useVenue";
import { useQueue } from "@/lib/useQueue";
import { approvalActions, queueActions } from "@/lib/queueActions";
import NowPlayingPanel from "./NowPlayingPanel";
import QueueRow from "./QueueRow";
import AddSongModal from "./AddSongModal";
import PendingApprovalsPanel from "./operator/PendingApprovalsPanel";
import PlayLogPanel from "./operator/PlayLogPanel";
import { EmergencyBanner, EmergencyStopButton, StageSettingsPanel } from "./operator/StageControls";
import { EmptyState, InlineError, Panel, Skeleton, errorMessage } from "./operator/ui";

const MANAGE_ROLES = new Set(["OPERATOR", "VENUE_ADMIN", "SUPER_ADMIN"]);
const APPROVAL_POLL_MS = 30_000;

export default function OperatorDashboard({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const { venue, error: venueError } = useVenue();
  const [showAddSong, setShowAddSong] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [approvals, setApprovals] = useState<PendingApprovalDTO[]>([]);
  const [approvalsLoading, setApprovalsLoading] = useState(true);
  const [approvalsError, setApprovalsError] = useState<string | null>(null);
  const canManage = MANAGE_ROLES.has(user.roleKey);

  const loadApprovals = useCallback(() => {
    approvalActions
      .list()
      .then((list) => {
        setApprovals(list);
        setApprovalsError(null);
      })
      .catch((err) => setApprovalsError(errorMessage(err, "Could not load pending approvals")))
      .finally(() => setApprovalsLoading(false));
  }, []);

  const { snapshot, connected, loadError, joinDenied, refresh } = useQueue(venue?.id ?? null, {
    onApprovalNeeded: (a) => {
      setApprovals((prev) => (prev.some((p) => p.id === a.id) ? prev : [...prev, a]));
      setToast(`Approval needed: ${a.songTitle} for ${a.singerName}`);
    },
    onRequestCreated: (e) => setToast(`New request: ${e.song.title} for ${e.singerName}`),
  });

  // Another operator may decide an approval; a fresh snapshot is the cue to re-read the list.
  useEffect(() => {
    loadApprovals();
  }, [loadApprovals, snapshot?.serverTime]);

  useEffect(() => {
    const t = setInterval(loadApprovals, APPROVAL_POLL_MS);
    return () => clearInterval(t);
  }, [loadApprovals]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id || !snapshot) return;
    const ids = snapshot.pending.map((e) => e.id);
    const newIndex = ids.indexOf(String(over.id));
    if (newIndex === -1) return;
    try {
      await queueActions.move(String(active.id), newIndex);
    } catch (err) {
      setError(errorMessage(err, "Could not reorder"));
    }
  }

  const pending = snapshot?.pending ?? [];
  const totalWaitMin = pending.length > 0 ? Math.round((pending[pending.length - 1].estimatedWaitSeconds ?? 0) / 60) : 0;

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,rgba(230,184,0,0.06),transparent_55%)] p-4 lg:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-(--color-gold-400)/80">Operator station</div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">{venue?.name ?? "GOMOK Karaoke"}</h1>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-white/40">
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-emerald-400" : "bg-rose-400 animate-pulse"}`} />
            {connected ? "Live" : "Reconnecting…"} · {user.email}
          </div>
        </div>
        <nav className="flex flex-wrap items-center gap-2">
          {canManage && (
            <button
              onClick={() => setShowAddSong(true)}
              className="rounded-xl bg-(--color-gold-500) px-4 py-2.5 text-sm font-semibold text-black shadow-[0_8px_24px_-10px_rgba(230,184,0,0.6)] transition-all duration-150 hover:bg-(--color-gold-400) active:scale-[0.98]"
            >
              + Add song
            </button>
          )}
          {canManage && <EmergencyStopButton active={!!snapshot?.emergencyStopActive} onError={setError} />}
          <Link href="/operator/voting" className={navLink}>
            Live voting
          </Link>
          <Link href="/admin" className={navLink}>
            Admin
          </Link>
          <button onClick={onSignOut} className={navLink}>
            Sign out
          </button>
        </nav>
      </header>

      {snapshot?.emergencyStopActive && canManage && <EmergencyBanner onError={setError} />}

      <div className="mb-4 space-y-2 empty:hidden">
        {venueError && <InlineError message={`Can't reach the karaoke server: ${venueError}`} />}
        {loadError && <InlineError message={loadError} />}
        {joinDenied && <InlineError message={`Live updates unavailable: ${joinDenied}. Try signing in again.`} />}
        {error && <InlineError message={error} onDismiss={() => setError(null)} />}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div className="flex flex-col gap-5">
          {snapshot ? (
            <NowPlayingPanel nowPlaying={snapshot.nowPlaying} canManage={canManage} onError={setError} />
          ) : (
            <Skeleton className="h-[300px] rounded-2xl" />
          )}
          <PendingApprovalsPanel
            pending={approvals}
            loading={approvalsLoading}
            loadError={approvalsError}
            canManage={canManage}
            onChanged={loadApprovals}
            onError={setError}
          />
          <StageSettingsPanel roleKey={user.roleKey} onError={setError} onRotationChanged={refresh} />
        </div>

        <div className="flex flex-col gap-5">
          <Panel
            title={`Queue · ${pending.length}`}
            right={pending.length > 1 && totalWaitMin > 0 ? <span className="text-xs text-white/35">last in line sings in ~{totalWaitMin} min</span> : null}
          >
            {!snapshot ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : pending.length === 0 ? (
              <EmptyState icon="♫" title="No one in the queue yet" hint="Requests from table QR codes and request stations land here live. Use + Add song to queue someone yourself." />
            ) : (
              <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
                <SortableContext items={pending.map((e) => e.id)} strategy={verticalListSortingStrategy}>
                  <ul className="space-y-2">
                    {pending.map((entry, idx) => (
                      <QueueRow
                        key={entry.id}
                        entry={entry}
                        isFirst={idx === 0}
                        isLast={idx === pending.length - 1}
                        canManage={canManage}
                        hasNowPlaying={!!snapshot.nowPlaying}
                        onError={setError}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
            )}
          </Panel>

          <PlayLogPanel history={snapshot?.history ?? []} canManage={canManage} onError={setError} />
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-xl border border-(--color-gold-500)/30 bg-(--color-ink-800)/95 px-4 py-2.5 text-sm text-white shadow-2xl backdrop-blur">
          {toast}
        </div>
      )}

      {showAddSong && <AddSongModal onClose={() => setShowAddSong(false)} />}
    </div>
  );
}

const navLink =
  "rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm text-white/70 transition-colors duration-150 hover:border-white/20 hover:text-white";
