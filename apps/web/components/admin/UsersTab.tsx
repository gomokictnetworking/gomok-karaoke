"use client";

import { useState } from "react";
import type { AdminUserDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, humanize, useLoad } from "@/lib/adminApi";
import { Badge, Button, DataTable, Empty, Field, Input, LoadState, Modal, Notice, PageHeader, Select, useSaver, useToast } from "./ui";

const ROLE_INFO: Record<string, { tone: "gold" | "blue" | "neutral" | "green"; text: string }> = {
  SUPER_ADMIN: { tone: "gold", text: "Everything, across every venue." },
  VENUE_ADMIN: { tone: "gold", text: "Full back office for this venue: library, settings, customers, staff." },
  OPERATOR: { tone: "blue", text: "Runs the queue and stage; read-only access to most of the back office, can approve requests and triage feedback." },
  STAFF: { tone: "neutral", text: "Floor staff: can see the table list." },
};

export default function UsersTab({ user }: ScreenProps) {
  const users = useLoad(() => api.get<{ users: AdminUserDTO[] }>("/api/admin/users").then((r) => r.users));
  const [open, setOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Staff & roles"
        description="Accounts that can sign in to the operator station and back office for this venue."
        actions={<Button variant="primary" onClick={() => setOpen(true)}>+ Add staff account</Button>}
      />
      <LoadState state={users}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No staff accounts" icon="☺" />
          ) : (
            <DataTable head={["Name", "Email", "Role", "Status"]}>
              {list.map((u) => (
                <tr key={u.id}>
                  <td className="font-medium text-white">
                    {u.displayName}
                    {u.email === user.email && <span className="ml-2 text-xs text-white/35">(you)</span>}
                  </td>
                  <td className="text-white/55">{u.email}</td>
                  <td><Badge tone={ROLE_INFO[u.role]?.tone ?? "neutral"}>{humanize(u.role)}</Badge></td>
                  <td>{u.isActive ? <Badge tone="green">Active</Badge> : <Badge>Disabled</Badge>}</td>
                </tr>
              ))}
            </DataTable>
          )
        }
      </LoadState>
      <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {Object.entries(ROLE_INFO).map(([role, info]) => (
          <div key={role} className="rounded-2xl border border-white/10 bg-(--color-ink-900)/60 p-4">
            <Badge tone={info.tone}>{humanize(role)}</Badge>
            <p className="mt-2 text-xs leading-relaxed text-white/45">{info.text}</p>
          </div>
        ))}
      </div>
      <div className="mt-4">
        <Notice>The admin API supports creating staff accounts; editing roles, resetting passwords and disabling accounts aren&apos;t available through it yet.</Notice>
      </div>
      {open && <AddUserModal onClose={() => setOpen(false)} onCreated={() => { setOpen(false); void users.reload(); }} />}
    </div>
  );
}

function AddUserModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ displayName: "", email: "", password: "", role: "OPERATOR" });
  const { busy, run } = useSaver();
  const toast = useToast();

  async function submit() {
    if (!form.displayName.trim()) return toast.error("Name is required");
    if (!/^\S+@\S+\.\S+$/.test(form.email)) return toast.error("Enter a valid email address");
    if (form.password.length < 8) return toast.error("Password must be at least 8 characters");
    const ok = await run(() => api.post("/api/admin/users", { ...form, displayName: form.displayName.trim(), email: form.email.trim() }), `Account created for ${form.email.trim()}`);
    if (ok) onCreated();
  }

  return (
    <Modal title="Add staff account" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={submit}>Create account</Button></>}>
      <div className="space-y-3">
        <Field label="Display name"><Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} autoFocus /></Field>
        <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Temporary password" hint="At least 8 characters. Share it securely with the staff member."><Input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="Role">
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="OPERATOR">Operator</option>
            <option value="STAFF">Staff</option>
            <option value="VENUE_ADMIN">Venue admin</option>
          </Select>
        </Field>
        <p className="text-xs text-white/40">{ROLE_INFO[form.role]?.text}</p>
      </div>
    </Modal>
  );
}
