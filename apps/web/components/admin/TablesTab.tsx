"use client";

import { useState } from "react";
import type { TableDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, errorMessage, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, Empty, Field, Input, LinkButton, LoadState, Modal, PageHeader, useSaver, useToast } from "./ui";

export default function TablesTab({ canManage, user }: ScreenProps) {
  const tables = useLoad(() => api.get<{ tables: TableDTO[] }>("/api/tables").then((r) => r.tables));
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [qrFor, setQrFor] = useState<{ table: TableDTO; dataUrl: string; url: string } | null>(null);
  const { busy, run } = useSaver();
  const toast = useToast();
  const canQr = ["VENUE_ADMIN", "SUPER_ADMIN", "OPERATOR"].includes(user.roleKey);

  async function addTable() {
    if (!label.trim() || !code.trim()) return toast.error("Label and code are both required");
    if (!/^[A-Za-z0-9_-]+$/.test(code.trim())) return toast.error("Use letters, numbers, - or _ for the code (it goes in the QR link)");
    const ok = await run(() => api.post("/api/tables", { label: label.trim(), code: code.trim() }), `Added ${label.trim()}`);
    if (ok) {
      setLabel("");
      setCode("");
      void tables.reload();
    }
  }

  async function toggleActive(t: TableDTO) {
    const ok = await run(() => api.patch(`/api/tables/${t.id}/active`, { isActive: !t.isActive }), `${t.label} ${t.isActive ? "deactivated" : "activated"}`);
    if (ok) tables.setData((prev) => prev?.map((x) => (x.id === t.id ? { ...x, isActive: !t.isActive } : x)) ?? prev);
  }

  async function showQr(t: TableDTO) {
    try {
      const baseUrl = window.location.origin;
      const res = await api.get<{ dataUrl: string }>(`/api/tables/${t.id}/qr?baseUrl=${encodeURIComponent(baseUrl)}`);
      setQrFor({ table: t, dataUrl: res.dataUrl, url: `${baseUrl}/request?table=${encodeURIComponent(t.code)}` });
    } catch (err) {
      toast.error(errorMessage(err, "Failed to generate QR code"));
    }
  }

  function printQr() {
    if (!qrFor) return;
    const w = window.open("", "_blank", "width=480,height=640");
    if (!w) return toast.error("Allow pop-ups to print the QR code");
    w.document.write(
      `<html><head><title>${qrFor.table.label}</title></head><body style="font-family:system-ui;text-align:center;padding:24px">` +
        `<img src="${qrFor.dataUrl}" style="width:320px;height:320px"/><h2>${qrFor.table.label.replace(/</g, "&lt;")}</h2>` +
        `<p>Scan to request a song</p><script>window.onload=()=>{window.print()}</script></body></html>`
    );
    w.document.close();
  }

  return (
    <div>
      <PageHeader title="Tables & QR codes" description="Each table gets a QR code that opens the song request page pre-filled with that table." />
      {canManage && (
        <Card className="mb-5" title="Add a table">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Label" className="w-56"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Table 6" maxLength={60} /></Field>
            <Field label="Code (used in the QR link)" className="w-56"><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="6" maxLength={30} /></Field>
            <Button variant="primary" busy={busy} onClick={addTable}>+ Add table</Button>
          </div>
        </Card>
      )}
      <LoadState state={tables}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No tables yet" icon="▦">Add your first table to generate its QR code.</Empty>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {list.map((t) => (
                <div key={t.id} className={`rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-4 transition-colors duration-150 hover:border-white/20 ${t.isActive ? "" : "opacity-60"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium text-white">{t.label}</div>
                    {t.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
                  </div>
                  <div className="mt-1 font-mono text-xs text-white/40">?table={t.code}</div>
                  <div className="mt-4 flex gap-3">
                    {canQr && <LinkButton onClick={() => showQr(t)}>View QR</LinkButton>}
                    {canManage && <LinkButton tone="muted" onClick={() => toggleActive(t)}>{t.isActive ? "Deactivate" : "Activate"}</LinkButton>}
                  </div>
                </div>
              ))}
            </div>
          )
        }
      </LoadState>

      {qrFor && (
        <Modal
          title={`QR code - ${qrFor.table.label}`}
          onClose={() => setQrFor(null)}
          footer={
            <>
              <a href={qrFor.dataUrl} download={`qr-${qrFor.table.code}.png`} className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-white/80 hover:bg-white/[0.08]">
                Download PNG
              </a>
              <Button variant="primary" onClick={printQr}>Print</Button>
            </>
          }
        >
          <div className="rounded-xl bg-white p-5 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrFor.dataUrl} alt={`QR code for ${qrFor.table.label}`} className="mx-auto h-64 w-64" />
            <p className="mt-2 font-semibold text-black">{qrFor.table.label}</p>
          </div>
          <p className="mt-3 text-center font-mono text-xs break-all text-white/45">{qrFor.url}</p>
        </Modal>
      )}
    </div>
  );
}
