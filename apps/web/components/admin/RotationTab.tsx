"use client";

import type { RotationSingerDTO } from "@gomok/shared";
import type { ScreenProps } from "../AdminDashboard";
import { api, formatDateTime, useLoad } from "@/lib/adminApi";
import { Badge, Button, DataTable, Empty, LoadState, PageHeader } from "./ui";

export default function RotationTab({ navigate }: ScreenProps) {
  const singers = useLoad(() => api.get<{ singers: RotationSingerDTO[] }>("/api/admin/rotation").then((r) => r.singers));
  return (
    <div>
      <PageHeader
        title="Singer rotation"
        description="What fair-rotation mode knows about tonight's singers: who's new and when each last sang."
        actions={<><Button onClick={() => navigate("settings")}>Rotation mode settings</Button><Button onClick={singers.reload}>Refresh</Button></>}
      />
      <LoadState state={singers}>
        {(list) =>
          list.length === 0 ? (
            <Empty title="No rotation data yet" icon="↻">Singers appear here once they've been queued or performed.</Empty>
          ) : (
            <DataTable head={["Singer", "First-timer", "Last performed", "Updated"]}>
              {list.map((s) => (
                <tr key={s.singerName}>
                  <td className="font-medium text-white">{s.singerName}</td>
                  <td>{s.isFirstTime ? <Badge tone="gold">First time</Badge> : <span className="text-white/35">-</span>}</td>
                  <td className="text-white/55">{s.lastPlayedAt ? formatDateTime(s.lastPlayedAt) : "Hasn't sung yet"}</td>
                  <td className="text-white/40">{formatDateTime(s.updatedAt)}</td>
                </tr>
              ))}
            </DataTable>
          )
        }
      </LoadState>
    </div>
  );
}
