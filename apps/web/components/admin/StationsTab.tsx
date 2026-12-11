"use client";

import { useState } from "react";
import type { RequestStationDTO, TableDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, useLoad } from "@/lib/adminApi";
import { Button, Card, ConfirmButton, DataTable, Empty, Field, Input, LoadState, Notice, PageHeader, Select, useSaver, useToast } from "./ui";

export default function StationsTab({ canManage, navigate }: ScreenProps) {
  const stations = useLoad(() => api.get<{ stations: RequestStationDTO[] }>("/api/admin/request-stations").then((r) => r.stations));
  const tables = useLoad(() => api.get<{ tables: TableDTO[] }>("/api/tables").then((r) => r.tables));
  const [name, setName] = useState("");
  const [tableId, setTableId] = useState("");
  const { busy, run } = useSaver();
  const toast = useToast();

  async function add() {
    if (!name.trim()) return toast.error("Give the station a name, e.g. 'Bar kiosk'");
    const ok = await run(() => api.post("/api/admin/request-stations", { name: name.trim(), tableId: tableId || null }), `Station "${name.trim()}" created`);
    if (ok) {
      setName("");
      setTableId("");
      void stations.reload();
    }
  }

  return (
    <div>
      <PageHeader title="Request stations" description="Named kiosks (tablets or a shared screen) where customers request songs in person. Requests made there are tagged with the station name, and optionally a table." />
      {canManage && (
        <Card className="mb-5" title="Add a station">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Station name" className="w-64"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Bar kiosk" /></Field>
            <Field label="Linked table (optional)" className="w-56">
              <Select value={tableId} onChange={(e) => setTableId(e.target.value)}>
                <option value="">No table</option>
                {(tables.data ?? []).filter((t) => t.isActive).map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </Select>
            </Field>
            <Button variant="primary" busy={busy} onClick={add}>+ Add station</Button>
          </div>
        </Card>
      )}
      <LoadState state={stations}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No request stations" icon="⌂">Customers can still request from their phones via table QR codes.</Empty>
          ) : (
            <DataTable head={["Station", "Linked table", "Kiosk link", ""]}>
              {list.map((s) => (
                <tr key={s.id}>
                  <td className="font-medium text-white">{s.name}</td>
                  <td className="text-white/55">{s.tableLabel ? `${s.tableLabel} (code ${s.tableCode})` : "-"}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <code className="font-mono text-xs text-white/45 select-all">/station?id={s.id.slice(0, 8)}…</code>
                      <Button size="sm" onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(`${window.location.origin}/station?id=${s.id}`);
                          toast.success("Kiosk link copied - open it on the station's tablet");
                        } catch {
                          toast.error("Couldn't access the clipboard");
                        }
                      }}>Copy link</Button>
                    </div>
                  </td>
                  <td className="text-right">
                    {canManage && (
                      <ConfirmButton small title={`Delete station "${s.name}"?`} message="Kiosks configured with this station name will no longer match a station." confirmLabel="Delete" onConfirm={async () => {
                        const ok = await run(() => api.delete(`/api/admin/request-stations/${s.id}`), "Station deleted");
                        if (ok) void stations.reload();
                      }}>Delete</ConfirmButton>
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
          )
        }
      </LoadState>
      <div className="mt-4">
        <Notice>
          Whether customers may pick a song version at a station is set under{" "}
          <button className="text-(--color-gold-400) hover:underline" onClick={() => navigate("approvals")}>Acceptance &amp; approvals</button>.
        </Notice>
      </div>
    </div>
  );
}
