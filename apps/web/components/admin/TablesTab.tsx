"use client";

import { useEffect, useState } from "react";
import type { TableDTO } from "@gomok/shared";
import { api, ApiError } from "@/lib/api";

export default function TablesTab({ canManage }: { canManage: boolean }) {
  const [tables, setTables] = useState<TableDTO[]>([]);
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [qrFor, setQrFor] = useState<{ table: TableDTO; dataUrl: string } | null>(null);

  function reload() {
    api
      .get<{ tables: TableDTO[] }>("/api/tables")
      .then((r) => setTables(r.tables))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load tables"));
  }

  useEffect(reload, []);

  async function addTable() {
    if (!label.trim() || !code.trim()) {
      setError("Label and code are required");
      return;
    }
    try {
      await api.post("/api/tables", { label: label.trim(), code: code.trim() });
      setLabel("");
      setCode("");
      setError(null);
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create table");
    }
  }

  async function toggleActive(table: TableDTO) {
    try {
      await api.patch(`/api/tables/${table.id}/active`, { isActive: !table.isActive });
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update table");
    }
  }

  async function showQr(table: TableDTO) {
    try {
      const baseUrl = `${window.location.protocol}//${window.location.hostname}:3000`;
      const res = await api.get<{ dataUrl: string }>(`/api/tables/${table.id}/qr?baseUrl=${encodeURIComponent(baseUrl)}`);
      setQrFor({ table, dataUrl: res.dataUrl });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to generate QR code");
    }
  }

  return (
    <div>
      {canManage && (
        <div className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-white/10 bg-white/5 p-4">
          <div>
            <label className="mb-1 block text-xs text-white/40">Label</label>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Table 6" className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white" />
          </div>
          <div>
            <label className="mb-1 block text-xs text-white/40">Code (used in QR URL)</label>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="6" className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white" />
          </div>
          <button onClick={addTable} className="rounded-lg bg-(--color-gold-500) px-4 py-2 text-sm font-semibold text-black">
            + Add Table
          </button>
        </div>
      )}

      {error && <p className="mb-3 text-sm text-rose-400">{error}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {tables.map((t) => (
          <div key={t.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="font-medium text-white">{t.label}</div>
            <div className="text-xs text-white/40">code: {t.code}</div>
            <div className={`mt-1 text-xs ${t.isActive ? "text-emerald-400" : "text-white/30"}`}>{t.isActive ? "Active" : "Inactive"}</div>
            <div className="mt-2 flex gap-2">
              <button onClick={() => showQr(t)} className="text-xs text-(--color-gold-400) underline underline-offset-2">
                View QR
              </button>
              {canManage && (
                <button onClick={() => toggleActive(t)} className="text-xs text-white/50 underline underline-offset-2">
                  {t.isActive ? "Deactivate" : "Activate"}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {qrFor && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4" onClick={() => setQrFor(null)}>
          <div onClick={(e) => e.stopPropagation()} className="rounded-2xl bg-white p-6 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrFor.dataUrl} alt={`QR code for ${qrFor.table.label}`} className="mx-auto h-64 w-64" />
            <p className="mt-3 font-semibold text-black">{qrFor.table.label}</p>
            <p className="text-xs text-black/50">Print this and place it on the table.</p>
            <button onClick={() => setQrFor(null)} className="mt-3 rounded-lg bg-black px-4 py-2 text-sm text-white">
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
