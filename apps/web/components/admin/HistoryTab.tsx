"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";

interface HistoryItem {
  id: string;
  songTitle: string;
  artist: string;
  singerName: string;
  tableLabel: string | null;
  status: string;
  requestedAt: string;
  completedAt: string | null;
  durationPlayedSeconds: number | null;
}

export default function HistoryTab() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<{ items: HistoryItem[] }>("/api/admin/history?take=100")
      .then((r) => setItems(r.items))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load history"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-white/40">Loading…</p>;
  if (error) return <p className="text-rose-400">{error}</p>;

  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full text-sm">
        <thead className="bg-white/5 text-left text-white/40">
          <tr>
            <th className="px-3 py-2">When</th>
            <th className="px-3 py-2">Song</th>
            <th className="px-3 py-2">Singer</th>
            <th className="px-3 py-2">Table</th>
            <th className="px-3 py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((h) => (
            <tr key={h.id} className="border-t border-white/5">
              <td className="px-3 py-2 text-white/50">{new Date(h.completedAt ?? h.requestedAt).toLocaleString()}</td>
              <td className="px-3 py-2 text-white">
                {h.songTitle} <span className="text-white/40">- {h.artist}</span>
              </td>
              <td className="px-3 py-2 text-white/70">{h.singerName}</td>
              <td className="px-3 py-2 text-white/40">{h.tableLabel ?? "-"}</td>
              <td className="px-3 py-2">{h.status}</td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={5} className="px-3 py-8 text-center text-white/30">
                No history yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
