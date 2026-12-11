"use client";

import { useState } from "react";
import type { MenuCategoryDTO, MenuItemDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, ConfirmButton, Empty, Field, Input, LoadState, Modal, PageHeader, Textarea, Toggle, useSaver, useToast } from "./ui";

function price(i: MenuItemDTO) {
  return i.priceAmount == null ? "-" : `${i.currency} ${i.priceAmount.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export default function MenuTab({ canManage }: ScreenProps) {
  const menu = useLoad(() => api.get<{ categories: MenuCategoryDTO[] }>("/api/admin/menu").then((r) => r.categories));
  const [newCat, setNewCat] = useState("");
  const [item, setItem] = useState<{ categoryId: string; item: MenuItemDTO | null } | null>(null);
  const [renaming, setRenaming] = useState<MenuCategoryDTO | null>(null);
  const { busy, run } = useSaver();
  const toast = useToast();

  async function addCategory() {
    if (!newCat.trim()) return toast.error("Category name is required");
    const ok = await run(() => api.post("/api/admin/menu/categories", { name: newCat.trim(), sortOrder: menu.data?.length ?? 0 }), `Category "${newCat.trim()}" added`);
    if (ok) {
      setNewCat("");
      void menu.reload();
    }
  }

  async function patchCategory(c: MenuCategoryDTO, body: Record<string, unknown>, msg: string) {
    const ok = await run(() => api.patch(`/api/admin/menu/categories/${c.id}`, body), msg);
    if (ok) void menu.reload();
  }

  async function patchItem(i: MenuItemDTO, body: Record<string, unknown>, msg: string) {
    const ok = await run(() => api.patch(`/api/admin/menu/items/${i.id}`, body), msg);
    if (ok) void menu.reload();
  }

  return (
    <div>
      <PageHeader title="Menu" description="Food and drinks customers can browse in the app. Unavailable items stay listed here but are hidden from customers." />
      {canManage && (
        <Card className="mb-5" title="Add a category">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Name" className="w-72"><Input value={newCat} maxLength={120} onChange={(e) => setNewCat(e.target.value)} placeholder="Cocktails" /></Field>
            <Button variant="primary" busy={busy} onClick={addCategory}>+ Add category</Button>
          </div>
        </Card>
      )}
      <LoadState state={menu}>
        {(cats) =>
          cats.length === 0 ? <Empty title="The menu is empty" icon="☕">{canManage ? "Add a category, then add items to it." : undefined}</Empty> : (
            <div className="space-y-5">
              {cats.map((c, ci) => (
                <Card
                  key={c.id}
                  className={c.isActive ? "" : "opacity-60"}
                  title={<span className="flex items-center gap-2">{c.name} {!c.isActive && <Badge>Hidden</Badge>} <span className="text-xs font-normal text-white/35">{c.items.length} item{c.items.length === 1 ? "" : "s"}</span></span>}
                  actions={canManage && (
                    <>
                      <Button size="sm" disabled={ci === 0} aria-label="Move category up" onClick={() => patchCategory(c, { sortOrder: cats[ci - 1].sortOrder - 1 }, "Category moved")}>↑</Button>
                      <Button size="sm" disabled={ci === cats.length - 1} aria-label="Move category down" onClick={() => patchCategory(c, { sortOrder: cats[ci + 1].sortOrder + 1 }, "Category moved")}>↓</Button>
                      <Button size="sm" onClick={() => setRenaming(c)}>Rename</Button>
                      <Button size="sm" onClick={() => patchCategory(c, { isActive: !c.isActive }, c.isActive ? "Category hidden" : "Category shown")}>{c.isActive ? "Hide" : "Show"}</Button>
                      <ConfirmButton small title={`Delete "${c.name}"?`} message="The category and every item in it are deleted." confirmLabel="Delete category" onConfirm={async () => {
                        const ok = await run(() => api.delete(`/api/admin/menu/categories/${c.id}`), "Category deleted");
                        if (ok) void menu.reload();
                      }}>Delete</ConfirmButton>
                      <Button size="sm" variant="primary" onClick={() => setItem({ categoryId: c.id, item: null })}>+ Item</Button>
                    </>
                  )}
                >
                  {c.items.length === 0 ? <p className="text-xs text-white/35">No items in this category.</p> : (
                    <div className="divide-y divide-white/5">
                      {c.items.map((i) => (
                        <div key={i.id} className={`flex flex-wrap items-center gap-3 py-2.5 ${i.isAvailable ? "" : "opacity-55"}`}>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-white">{i.name}</span>
                              {i.isFeatured && <Badge tone="gold">Featured</Badge>}
                              {!i.isAvailable && <Badge tone="amber">Unavailable</Badge>}
                            </div>
                            {i.description && <p className="mt-0.5 text-xs text-white/45">{i.description}</p>}
                          </div>
                          <span className="w-28 text-right text-sm text-white/75 tabular-nums">{price(i)}</span>
                          {canManage && (
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => patchItem(i, { isAvailable: !i.isAvailable }, i.isAvailable ? `${i.name} marked unavailable` : `${i.name} available again`)}>{i.isAvailable ? "86 it" : "Restock"}</Button>
                              <Button size="sm" onClick={() => setItem({ categoryId: c.id, item: i })}>Edit</Button>
                              <ConfirmButton small title={`Delete "${i.name}"?`} confirmLabel="Delete item" onConfirm={async () => {
                                const ok = await run(() => api.delete(`/api/admin/menu/items/${i.id}`), "Item deleted");
                                if (ok) void menu.reload();
                              }}>Delete</ConfirmButton>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )
        }
      </LoadState>
      {item && <ItemModal categoryId={item.categoryId} item={item.item} nextSort={menu.data?.find((c) => c.id === item.categoryId)?.items.length ?? 0} onClose={() => setItem(null)} onSaved={() => { setItem(null); void menu.reload(); }} />}
      {renaming && <RenameModal c={renaming} onClose={() => setRenaming(null)} onSaved={() => { setRenaming(null); void menu.reload(); }} />}
    </div>
  );
}

function RenameModal({ c, onClose, onSaved }: { c: MenuCategoryDTO; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(c.name);
  const { busy, run } = useSaver();
  return (
    <Modal title="Rename category" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} disabled={!name.trim()} onClick={async () => {
      const ok = await run(() => api.patch(`/api/admin/menu/categories/${c.id}`, { name: name.trim() }), "Category renamed");
      if (ok) onSaved();
    }}>Save</Button></>}>
      <Field label="Name"><Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
    </Modal>
  );
}

function ItemModal({ categoryId, item, nextSort, onClose, onSaved }: { categoryId: string; item: MenuItemDTO | null; nextSort: number; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: item?.name ?? "",
    description: item?.description ?? "",
    priceAmount: item?.priceAmount?.toString() ?? "",
    currency: item?.currency ?? "NGN",
    isFeatured: item?.isFeatured ?? false,
    isAvailable: item?.isAvailable ?? true,
    sortOrder: (item?.sortOrder ?? nextSort).toString(),
  });
  const { busy, run } = useSaver();
  const toast = useToast();

  async function save() {
    if (!f.name.trim()) return toast.error("Name is required");
    const body: Record<string, unknown> = { name: f.name.trim(), description: f.description.trim(), isFeatured: f.isFeatured };
    if (f.priceAmount !== "") {
      const p = Number(f.priceAmount);
      if (!Number.isFinite(p) || p < 0) return toast.error("Price must be 0 or more");
      body.priceAmount = p;
    }
    const s = Number(f.sortOrder);
    if (!Number.isInteger(s)) return toast.error("Sort order must be a whole number");
    body.sortOrder = s;
    const ok = await run(
      () => (item ? api.patch(`/api/admin/menu/items/${item.id}`, { ...body, isAvailable: f.isAvailable }) : api.post("/api/admin/menu/items", { ...body, categoryId, currency: f.currency.trim() || undefined })),
      item ? "Item saved" : "Item added"
    );
    if (ok) onSaved();
  }

  return (
    <Modal title={item ? `Edit ${item.name}` : "New menu item"} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>Save item</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" className="col-span-2"><Input value={f.name} maxLength={160} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="Description" className="col-span-2"><Textarea rows={3} maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Price"><Input type="number" min={0} step="0.01" value={f.priceAmount} onChange={(e) => setF({ ...f, priceAmount: e.target.value })} /></Field>
        <Field label="Currency" hint={item ? "Set when the item is created." : undefined}><Input disabled={!!item} value={f.currency} maxLength={10} onChange={(e) => setF({ ...f, currency: e.target.value })} /></Field>
        <Field label="Sort order"><Input type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} /></Field>
        <div className="col-span-2 space-y-3">
          <Toggle checked={f.isFeatured} onChange={(v) => setF({ ...f, isFeatured: v })} label="Featured" description="Highlighted at the top of the customer menu." />
          {item && <Toggle checked={f.isAvailable} onChange={(v) => setF({ ...f, isAvailable: v })} label="Available" />}
        </div>
      </div>
    </Modal>
  );
}
