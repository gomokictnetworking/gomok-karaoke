"use client";

import { useState } from "react";
import type { PendingApprovalDTO } from "@gomok/shared";
import { approvalActions } from "@/lib/queueActions";
import { Badge, EmptyState, Panel, SmallButton, Skeleton, errorMessage } from "./ui";

function timeAgo(iso: string): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  return `${Math.floor(s / 60)}m ago`;
}

/** Requests the venue's acceptance rules parked for an operator decision. */
export default function PendingApprovalsPanel({
  pending,
  loading,
  loadError,
  canManage,
  onChanged,
  onError,
}: {
  pending: PendingApprovalDTO[];
  loading: boolean;
  loadError: string | null;
  canManage: boolean;
  onChanged: () => void;
  onError: (message: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function decide(id: string, action: "approve" | "reject") {
    setBusyId(id);
    try {
      if (action === "approve") await approvalActions.approve(id);
      else await approvalActions.reject(id, reason.trim() || undefined);
      setRejecting(null);
      setReason("");
      onChanged();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          Awaiting approval
          {pending.length > 0 && (
            <span className="rounded-full bg-(--color-gold-500) px-1.5 py-px text-[11px] font-bold tracking-normal text-black">{pending.length}</span>
          )}
        </span>
      }
    >
      {loadError ? (
        <p className="text-sm text-rose-300">{loadError}</p>
      ) : loading ? (
        <div className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : pending.length === 0 ? (
        <EmptyState icon="✓" title="Nothing waiting" hint="Requests that need your OK (manual or hybrid acceptance) appear here instantly." />
      ) : (
        <ul className="space-y-2">
          {pending.map((p) => (
            <li key={p.id} className="rounded-xl border border-(--color-gold-500)/20 bg-(--color-gold-500)/[0.04] p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium text-white">
                    {p.songTitle} <span className="font-normal text-white/40">· {p.songArtist}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-white/50">
                    <span className="text-white/80">{p.singerName}</span>
                    {p.tableLabel && <span>· {p.tableLabel}</span>}
                    {p.stationName && <span>· via {p.stationName}</span>}
                    <span>· {timeAgo(p.createdAt)}</span>
                    {p.requestType !== "SOLO" && <Badge tone="gold">{p.requestType}</Badge>}
                    {p.customerId && <Badge>Member</Badge>}
                  </div>
                  {p.participantNames.length > 0 && <div className="mt-1 text-xs text-white/45">With {p.participantNames.join(", ")}</div>}
                  {p.privateNote && <div className="mt-1 rounded-lg bg-white/[0.04] px-2 py-1 text-xs italic text-white/60">“{p.privateNote}”</div>}
                </div>
                {canManage && rejecting !== p.id && (
                  <div className="flex shrink-0 gap-1.5">
                    <SmallButton variant="gold" disabled={busyId === p.id} onClick={() => decide(p.id, "approve")}>
                      Approve
                    </SmallButton>
                    <SmallButton disabled={busyId === p.id} onClick={() => setRejecting(p.id)}>
                      Reject
                    </SmallButton>
                  </div>
                )}
              </div>
              {rejecting === p.id && (
                <div className="mt-2 flex gap-2">
                  <input
                    autoFocus
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={500}
                    placeholder="Reason (optional, kept in the audit log)"
                    className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-sm text-white outline-none focus:border-(--color-gold-500)/50"
                  />
                  <SmallButton variant="danger" disabled={busyId === p.id} onClick={() => decide(p.id, "reject")}>
                    Confirm
                  </SmallButton>
                  <SmallButton onClick={() => setRejecting(null)}>Cancel</SmallButton>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
