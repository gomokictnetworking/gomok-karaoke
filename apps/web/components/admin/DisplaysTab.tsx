"use client";

import { useState } from "react";
import type { AdminDisplayDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, useLoad } from "@/lib/adminApi";
import { Badge, Button, Card, ConfirmButton, DataTable, Empty, Field, Input, LoadState, Notice, PageHeader, useSaver, useToast } from "./ui";

function seenRecently(d: AdminDisplayDTO) {
  return d.lastSeenAt ? Date.now() - new Date(d.lastSeenAt).getTime() < 5 * 60_000 : false;
}

export default function DisplaysTab({ canManage }: ScreenProps) {
  const displays = useLoad(() => api.get<{ displays: AdminDisplayDTO[] }>("/api/admin/displays").then((r) => r.displays));
  const [name, setName] = useState("");
  const [revealed, setRevealed] = useState<string | null>(null);
  const { busy, run } = useSaver();
  const toast = useToast();

  const pairingLink = (d: AdminDisplayDTO) => `${window.location.origin}/display?token=${d.pairingToken}`;

  async function add() {
    const ok = await run(async () => {
      const d = await api.post<AdminDisplayDTO>("/api/admin/displays", { name: name.trim() || undefined });
      setRevealed(d.id);
    }, "Display added - open its pairing link on the TV");
    if (ok) {
      setName("");
      void displays.reload();
    }
  }

  async function copy(d: AdminDisplayDTO) {
    try {
      await navigator.clipboard.writeText(pairingLink(d));
      toast.success("Pairing link copied");
    } catch {
      toast.error("Couldn't access the clipboard - select the link and copy it manually");
      setRevealed(d.id);
    }
  }

  return (
    <div>
      <PageHeader title="TV displays" description="Pair TVs and projectors with the venue. A display proves itself with its pairing token - no staff login is needed on the TV." />
      {canManage && (
        <Card className="mb-5" title="Pair a new display">
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Display name" className="w-72"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Main TV" maxLength={80} /></Field>
            <Button variant="primary" busy={busy} onClick={add}>+ Add display</Button>
          </div>
        </Card>
      )}
      <LoadState state={displays}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No paired displays" icon="▭">{canManage ? "Add a display, then open its pairing link in the TV's browser." : "An admin needs to pair a display."}</Empty>
          ) : (
            <DataTable head={["Display", "Status", "Last seen", "Pairing link", "Created", ""]}>
              {list.map((d) => (
                <tr key={d.id}>
                  <td className="font-medium text-white">{d.name}</td>
                  <td>{seenRecently(d) ? <Badge tone="green">Online</Badge> : d.lastSeenAt ? <Badge>Offline</Badge> : <Badge tone="amber">Never connected</Badge>}</td>
                  <td className="text-white/50">{formatDateTime(d.lastSeenAt)}</td>
                  <td className="max-w-xs">
                    {canManage ? (
                      revealed === d.id ? (
                        <code className="block font-mono text-xs break-all text-white/70 select-all">{pairingLink(d)}</code>
                      ) : (
                        <button onClick={() => setRevealed(d.id)} className="font-mono text-xs text-white/40 hover:text-white">
                          …/display?token=••••{d.pairingToken.slice(-4)} <span className="text-(--color-gold-400)">reveal</span>
                        </button>
                      )
                    ) : (
                      <span className="text-xs text-white/30">Admins only</span>
                    )}
                  </td>
                  <td className="text-white/40">{formatDateTime(d.createdAt)}</td>
                  <td>
                    {canManage && (
                      <div className="flex justify-end gap-2">
                        <Button size="sm" onClick={() => copy(d)}>Copy link</Button>
                        <ConfirmButton
                          small
                          variant="secondary"
                          title="Regenerate pairing token?"
                          message="The TV currently using this display is disconnected immediately and must be re-paired with the new link."
                          confirmLabel="Regenerate"
                          onConfirm={async () => {
                            const ok = await run(() => api.post(`/api/admin/displays/${d.id}/regenerate-token`), "New pairing token issued");
                            if (ok) {
                              setRevealed(d.id);
                              void displays.reload();
                            }
                          }}
                        >
                          Regenerate
                        </ConfirmButton>
                        <ConfirmButton
                          small
                          title={`Remove "${d.name}"?`}
                          message="The display is unpaired and disconnected. You can pair it again later with a new link."
                          confirmLabel="Remove display"
                          onConfirm={async () => {
                            const ok = await run(() => api.delete(`/api/admin/displays/${d.id}`), "Display removed");
                            if (ok) void displays.reload();
                          }}
                        >
                          Remove
                        </ConfirmButton>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </DataTable>
          )
        }
      </LoadState>
      <div className="mt-4">
        <Notice>The venue PC&apos;s built-in second screen pairs itself automatically through the desktop shell (it shows up here as &quot;This PC (built-in display)&quot;); there&apos;s nothing to do for it here.</Notice>
      </div>
    </div>
  );
}
