"use client";

import { useRef, useState } from "react";
import type { PromotionDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, apiAssetUrl, errorMessage, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, ConfirmButton, Empty, Field, Input, LoadState, PageHeader, Toggle, useSaver, useToast } from "./ui";

export default function PromotionsTab({ canManage }: ScreenProps) {
  const promos = useLoad(() => api.get<{ promotions: PromotionDTO[] }>("/api/admin/promotions").then((r) => r.promotions));
  const [title, setTitle] = useState("");
  const [seconds, setSeconds] = useState("10");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const { run } = useSaver();

  async function create() {
    if (!title.trim()) return toast.error("Give the promotion a title");
    if (!file) return toast.error("Choose an image or video");
    const n = Number(seconds);
    if (!Number.isInteger(n) || n < 3 || n > 120) return toast.error("Display time must be 3-120 seconds");
    setUploading(true);
    const form = new FormData();
    form.append("title", title.trim());
    form.append("displaySeconds", String(n));
    form.append("file", file);
    try {
      await api.upload("/api/admin/promotions", form);
      toast.success("Promotion uploaded");
      setTitle("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      void promos.reload();
    } catch (err) {
      toast.error(errorMessage(err, "Upload failed"));
    } finally {
      setUploading(false);
    }
  }

  async function patch(p: PromotionDTO, body: Partial<Pick<PromotionDTO, "title" | "displaySeconds" | "isActive">>, msg: string) {
    const ok = await run(async () => {
      const updated = await api.patch<PromotionDTO>(`/api/admin/promotions/${p.id}`, body);
      promos.setData((prev) => prev?.map((x) => (x.id === p.id ? updated : x)) ?? prev);
    }, msg);
    return ok;
  }

  async function move(p: PromotionDTO, direction: "UP" | "DOWN") {
    await run(async () => {
      const r = await api.post<{ promotions: PromotionDTO[] }>(`/api/admin/promotions/${p.id}/reorder`, { direction });
      promos.setData(r.promotions);
    });
  }

  return (
    <div>
      <PageHeader title="Idle-screen promotions" description="Images and short videos the TV cycles through between singers, in this order." />
      {canManage && (
        <Card className="mb-5" title="Upload a promotion" description="Images up to the server's promo image limit; videos up to 500 MB.">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Title" className="w-64"><Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Happy hour 6-8pm" /></Field>
            <Field label="Seconds on screen" className="w-36"><Input type="number" min={3} max={120} value={seconds} onChange={(e) => setSeconds(e.target.value)} /></Field>
            <Field label="Image or video">
              <input ref={fileRef} type="file" accept="image/*,video/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="admin-file block text-sm text-white/60" aria-label="Promotion file" />
            </Field>
            <Button variant="primary" busy={uploading} onClick={create}>Upload</Button>
          </div>
        </Card>
      )}
      <LoadState state={promos}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No promotions" icon="✦">The idle TV screen shows just the venue branding until you upload one.</Empty>
          ) : (
            <div className="space-y-3">
              {list.map((p, i) => (
                <PromoRow key={p.id} promo={p} index={i} total={list.length} canManage={canManage} onPatch={patch} onMove={move} onDelete={async () => {
                  const ok = await run(() => api.delete(`/api/admin/promotions/${p.id}`), "Promotion deleted");
                  if (ok) void promos.reload();
                }} />
              ))}
            </div>
          )
        }
      </LoadState>
    </div>
  );
}

function PromoRow({ promo: p, index, total, canManage, onPatch, onMove, onDelete }: {
  promo: PromotionDTO;
  index: number;
  total: number;
  canManage: boolean;
  onPatch: (p: PromotionDTO, body: Partial<Pick<PromotionDTO, "title" | "displaySeconds" | "isActive">>, msg: string) => Promise<boolean>;
  onMove: (p: PromotionDTO, d: "UP" | "DOWN") => void;
  onDelete: () => Promise<void>;
}) {
  const [title, setTitle] = useState(p.title);
  const [seconds, setSeconds] = useState(String(p.displaySeconds));
  const dirty = title.trim() !== p.title || seconds !== String(p.displaySeconds);
  const toast = useToast();
  const src = apiAssetUrl(p.mediaUrl);
  return (
    <div className={`flex flex-wrap items-center gap-4 rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-3 ${p.isActive ? "" : "opacity-60"}`}>
      <span className="w-6 text-center text-sm text-white/30 tabular-nums">{index + 1}</span>
      <div className="h-20 w-36 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-black">
        {p.mediaType === "VIDEO" ? (
          <video src={src} muted className="h-full w-full object-cover" preload="metadata" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={p.title} className="h-full w-full object-cover" />
        )}
      </div>
      <div className="flex min-w-48 flex-1 flex-wrap items-end gap-3">
        <Field label="Title" className="min-w-48 flex-1"><Input disabled={!canManage} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Seconds" className="w-24"><Input disabled={!canManage} type="number" min={3} max={120} value={seconds} onChange={(e) => setSeconds(e.target.value)} /></Field>
        <Badge>{p.mediaType}</Badge>
      </div>
      {canManage && (
        <div className="flex flex-wrap items-center gap-2">
          <Toggle checked={p.isActive} onChange={(v) => onPatch(p, { isActive: v }, v ? "Promotion shown" : "Promotion hidden")} label="Active" />
          {dirty && (
            <Button size="sm" variant="primary" onClick={() => {
              const n = Number(seconds);
              if (!title.trim() || !Number.isInteger(n) || n < 3 || n > 120) return toast.error("Title is required and seconds must be 3-120");
              void onPatch(p, { title: title.trim(), displaySeconds: n }, "Promotion saved");
            }}>Save</Button>
          )}
          <Button size="sm" disabled={index === 0} onClick={() => onMove(p, "UP")} aria-label="Move up">↑</Button>
          <Button size="sm" disabled={index === total - 1} onClick={() => onMove(p, "DOWN")} aria-label="Move down">↓</Button>
          <ConfirmButton small title={`Delete "${p.title}"?`} message="The promotion and its media file are deleted." confirmLabel="Delete" onConfirm={onDelete}>Delete</ConfirmButton>
        </div>
      )}
    </div>
  );
}
