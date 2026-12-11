"use client";

import { useEffect, useState } from "react";
import type { PlayHistoryPageDTO, QueueEntryDTO } from "@gomok/shared";
import { api } from "@/lib/api";
import { queueActions } from "@/lib/queueActions";
import { Badge, EmptyState, Panel, SmallButton, Skeleton, errorMessage, formatClock } from "./ui";

const STATUS_TONE: Record<string, "green" | "gold" | "rose" | "neutral"> = {
  COMPLETED: "green",
  SKIPPED: "gold",
  NO_SHOW: "rose",
  REMOVED: "neutral",
};

/**
 * Tonight's recent history from the snapshot (with Replay), plus the play
 * log from /api/admin/history, which is where the backend exposes what was
 * actually played and how many display interruptions each song suffered.
 * The log is refetched whenever the history in the snapshot changes.
 */
export default function PlayLogPanel({
  history,
  canManage,
  onError,
}: {
  history: QueueEntryDTO[];
  canManage: boolean;
  onError: (message: string) => void;
}) {
  const [tab, setTab] = useState<"recent" | "log">("recent");
  const [log, setLog] = useState<PlayHistoryPageDTO | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const historyKey = history.map((h) => h.id + h.status).join(",");

  useEffect(() => {
    if (tab !== "log") return;
    let cancelled = false;
    api
      .get<PlayHistoryPageDTO>("/api/admin/history?take=25")
      .then((r) => {
        if (cancelled) return;
        setLog(r);
        setLogError(null);
      })
      .catch((err) => !cancelled && setLogError(errorMessage(err, "Could not load the play log")));
    return () => {
      cancelled = true;
    };
  }, [tab, historyKey]);

  const tabBtn = (key: typeof tab, label: string) => (
    <button
      onClick={() => setTab(key)}
      className={`rounded-lg px-2.5 py-1 text-xs transition-colors duration-150 ${tab === key ? "bg-white/10 text-white" : "text-white/45 hover:text-white/80"}`}
    >
      {label}
    </button>
  );

  return (
    <Panel title="History" right={<div className="flex gap-1">{tabBtn("recent", "Recent")}{tabBtn("log", "Play log")}</div>}>
      {tab === "recent" ? (
        history.length === 0 ? (
          <EmptyState icon="♪" title="No songs finished yet tonight" />
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {history.slice(0, 12).map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate text-white/80">
                    {h.song.title} <span className="text-white/35">· {h.singerName}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/35">
                    <Badge tone={STATUS_TONE[h.status] ?? "neutral"}>{h.status.replace("_", " ")}</Badge>
                    {h.tableLabel && <span>{h.tableLabel}</span>}
                  </div>
                </div>
                {canManage && (
                  <SmallButton onClick={() => queueActions.replay(h.id).catch((err) => onError(errorMessage(err)))}>Replay</SmallButton>
                )}
              </li>
            ))}
          </ul>
        )
      ) : logError ? (
        <p className="text-sm text-rose-300">{logError}</p>
      ) : !log ? (
        <div className="space-y-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </div>
      ) : log.items.length === 0 ? (
        <EmptyState icon="♪" title="The play log is empty" hint="Every completed, skipped or no-show song is logged with its version, key, tempo and interruptions." />
      ) : (
        <ul className="divide-y divide-white/[0.06]">
          {log.items.map((item) => (
            <li key={item.id} className="py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-white/80">
                  {item.songTitle} <span className="text-white/35">· {item.singerName}</span>
                </span>
                <span className="shrink-0 text-[11px] tabular-nums text-white/35">
                  {item.completedAt ? new Date(item.completedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-white/35">
                <Badge tone={STATUS_TONE[item.status] ?? "neutral"}>{item.status.replace("_", " ")}</Badge>
                {item.durationPlayedSeconds !== null && <span>played {formatClock(item.durationPlayedSeconds)}</span>}
                {item.versionLabel && <span>· {item.versionLabel}</span>}
                {!!item.keyShiftSemitones && <span>· key {item.keyShiftSemitones > 0 ? "+" : ""}{item.keyShiftSemitones}</span>}
                {item.tempoPercent !== null && item.tempoPercent !== 100 && <span>· tempo {item.tempoPercent}%</span>}
                {item.operatorDisplayName && <span>· {item.operatorDisplayName}</span>}
                {!!item.interruptionCount && (
                  <Badge tone="rose">
                    {item.interruptionCount} display interruption{item.interruptionCount === 1 ? "" : "s"}
                  </Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
