"use client";

import { useState } from "react";
import type { PlayHistoryItemDTO, PlayHistoryPageDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, errorMessage, formatDateTime, humanize, useLoad } from "@/lib/adminApi";
import { Badge, Button, DataTable, Empty, LoadState, PageHeader, num, useToast } from "./ui";

const PAGE = 50;
const STATUS_TONE: Record<string, "green" | "amber" | "red" | "neutral"> = { COMPLETED: "green", SKIPPED: "amber", NO_SHOW: "red" };

function dur(s: number | null) {
  if (s == null) return "-";
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

export default function HistoryTab(_props: ScreenProps) {
  const first = useLoad(() => api.get<PlayHistoryPageDTO>(`/api/admin/history?take=${PAGE}`));
  const [more, setMore] = useState<PlayHistoryItemDTO[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const toast = useToast();
  const nextCursor = cursor === undefined ? first.data?.nextCursor ?? null : cursor;

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await api.get<PlayHistoryPageDTO>(`/api/admin/history?take=${PAGE}&before=${nextCursor}`);
      setMore((m) => [...m, ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't load more history"));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Play history"
        description="Every song that reached the stage: who sang it, which version, key/tempo changes, and how it ended."
        actions={<Button onClick={() => { setMore([]); setCursor(undefined); void first.reload(); }}>Refresh</Button>}
      />
      <LoadState state={first}>
        {(page) => {
          const items = [...page.items, ...more];
          return items.length === 0 ? <Empty title="No play history yet" icon="♫">Songs appear here once they finish, are skipped or are marked no-show.</Empty> : (
            <>
              <DataTable numeric={[6]} head={["Finished", "Song", "Singer", "Table", "Version", "Key / tempo", "Played", "Operator", "Status"]}>
                {items.map((h) => (
                  <tr key={h.id}>
                    <td className="whitespace-nowrap text-white/50">{formatDateTime(h.completedAt ?? h.requestedAt)}</td>
                    <td><div className="text-white">{h.songTitle}</div><div className="text-xs text-white/40">{h.artist}</div></td>
                    <td className="text-white/75">{h.singerName}</td>
                    <td className="text-white/45">{h.tableLabel ?? "-"}</td>
                    <td className="text-white/45">{h.versionLabel ?? "-"}</td>
                    <td className="text-xs text-white/45 tabular-nums">
                      {h.keyShiftSemitones ? `${h.keyShiftSemitones > 0 ? "+" : ""}${h.keyShiftSemitones} st` : "Key ±0"}
                      {" · "}
                      {h.tempoPercent ?? 100}%
                    </td>
                    <td className={`${num} text-white/60`}>{dur(h.durationPlayedSeconds)}</td>
                    <td className="text-white/45">{h.operatorDisplayName ?? "-"}</td>
                    <td>
                      <Badge tone={STATUS_TONE[h.status] ?? "neutral"}>{humanize(h.status)}</Badge>
                      {h.interruptionCount ? <span className="ml-1"><Badge tone="amber">{h.interruptionCount} interruption{h.interruptionCount === 1 ? "" : "s"}</Badge></span> : null}
                    </td>
                  </tr>
                ))}
              </DataTable>
              <div className="mt-4 flex justify-center">
                {nextCursor ? <Button busy={loadingMore} onClick={loadMore}>Load older</Button> : <span className="text-xs text-white/30">That&apos;s everything.</span>}
              </div>
            </>
          );
        }}
      </LoadState>
    </div>
  );
}
