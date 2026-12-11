"use client";

import { useState } from "react";
import type { AnnouncementType, CustomerNotificationListDTO } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import { Empty, ErrorBox, SkeletonList, cardClass, focusRing } from "@/components/customer/ui";
import { IconBell, IconCalendar, IconCrown, IconGift, IconLightbulb, IconMusic, IconStar } from "@/components/customer/icons";
import { api } from "@/lib/api";
import { errorMessage, formatDateTime, useApiData } from "@/lib/customerApi";

export default function NotificationsPage() {
  return <AccountShell title="Updates">{() => <Notifications />}</AccountShell>;
}

const TYPE_ICON: Record<AnnouncementType, React.ReactNode> = {
  NEW_SONG: <IconMusic className="h-4 w-4" />,
  EVENT: <IconCalendar className="h-4 w-4" />,
  PROMOTION: <IconGift className="h-4 w-4" />,
  MEMBERSHIP: <IconCrown className="h-4 w-4" />,
  BIRTHDAY: <IconStar className="h-4 w-4" />,
  GENERAL: <IconBell className="h-4 w-4" />,
  SUGGESTION_AVAILABLE: <IconLightbulb className="h-4 w-4" />,
};

function Notifications() {
  const { data, error, reload, setData } = useApiData<CustomerNotificationListDTO>("/api/customer/notifications");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function markRead(id: string) {
    setData((prev) =>
      prev
        ? {
            items: prev.items.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n)),
            unreadCount: Math.max(0, prev.unreadCount - (prev.items.find((n) => n.id === id && !n.readAt) ? 1 : 0)),
          }
        : prev
    );
    try {
      await api.post(`/api/customer/notifications/${id}/read`);
    } catch (err) {
      setActionError(errorMessage(err));
      reload();
    }
  }

  async function markAll() {
    setBusy(true);
    setActionError(null);
    try {
      await api.post("/api/customer/notifications/read-all");
      reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonList rows={4} label="Loading updates" />;
  if (data.items.length === 0)
    return (
      <Empty icon={<IconBell />} title="You're all caught up">
        News about new songs, events and offers from the venue will appear here.
      </Empty>
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-white/45">{data.unreadCount > 0 ? `${data.unreadCount} unread` : "All read"}</p>
        {data.unreadCount > 0 && (
          <button
            onClick={markAll}
            disabled={busy}
            className={`rounded-lg text-sm font-medium text-(--color-gold-400) transition-opacity duration-150 hover:opacity-80 disabled:opacity-40 ${focusRing}`}
          >
            {busy ? "Marking…" : "Mark all as read"}
          </button>
        )}
      </div>
      {actionError && <ErrorBox message={actionError} />}
      <ul className="space-y-2">
        {data.items.map((n) => (
          <li key={n.id}>
            <button
              onClick={() => !n.readAt && markRead(n.id)}
              aria-label={n.readAt ? undefined : `${n.title} (unread, tap to mark as read)`}
              className={`${cardClass} flex w-full items-start gap-3 p-4 text-left transition duration-150 ${focusRing} ${
                n.readAt ? "cursor-default opacity-60" : "hover:border-white/20"
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  n.readAt ? "border border-white/10 text-white/40" : "bg-(--color-gold-500)/10 text-(--color-gold-400)"
                }`}
              >
                {TYPE_ICON[n.type] ?? <IconBell className="h-4 w-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium text-white">{n.title}</span>
                  {!n.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-(--color-gold-500)" aria-hidden />}
                </span>
                <span className="mt-0.5 block whitespace-pre-line text-sm text-white/55">{n.body}</span>
                <span className="mt-1.5 block text-xs text-white/30">{formatDateTime(n.createdAt)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
