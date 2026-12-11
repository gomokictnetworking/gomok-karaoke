"use client";

import { useState } from "react";
import Link from "next/link";
import type { SongDTO } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import { Empty, ErrorBox, ExplicitBadge, SkeletonList, cardClass, focusRing } from "@/components/customer/ui";
import { IconChevronRight, IconHeart, IconMusic } from "@/components/customer/icons";
import { api } from "@/lib/api";
import { errorMessage, useApiData } from "@/lib/customerApi";

export default function FavoritesPage() {
  return <AccountShell title="Favorites">{() => <Favorites />}</AccountShell>;
}

function Favorites() {
  const { data, error, reload, setData } = useApiData<{ songs: SongDTO[] }>("/api/customer/favorites");
  const [removing, setRemoving] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function remove(songId: string) {
    setRemoving(songId);
    setActionError(null);
    try {
      await api.delete(`/api/customer/favorites/${songId}`);
      setData((prev) => (prev ? { songs: prev.songs.filter((s) => s.id !== songId) } : prev));
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setRemoving(null);
    }
  }

  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <SkeletonList rows={4} label="Loading favorites" />;
  if (data.songs.length === 0)
    return (
      <Empty
        icon={<IconHeart />}
        title="No favorites yet"
        action={
          <Link href="/request" className={`inline-flex items-center gap-1 rounded-lg text-sm font-medium text-(--color-gold-400) ${focusRing}`}>
            Browse songs <IconChevronRight className="h-4 w-4" />
          </Link>
        }
      >
        Tap the heart on any song when you request it to save it here.
      </Empty>
    );

  return (
    <div className="space-y-3">
      {actionError && <ErrorBox message={actionError} />}
      <ul className="space-y-2">
        {data.songs.map((s) => (
          <li key={s.id} className={`${cardClass} flex items-center gap-3 p-3 pl-4`}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/40">
              <IconMusic className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center font-medium text-white">
                <span className="truncate">{s.title}</span>
                {s.isExplicit && <ExplicitBadge />}
              </div>
              <div className="truncate text-sm text-white/40">{s.artist}</div>
            </div>
            <button
              onClick={() => remove(s.id)}
              disabled={removing === s.id}
              aria-label={`Remove ${s.title} from favorites`}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-(--color-gold-400) transition duration-150 hover:bg-white/[0.06] active:scale-95 disabled:opacity-40 ${focusRing}`}
            >
              <IconHeart filled className="h-5 w-5" />
            </button>
            <Link
              href={`/request?q=${encodeURIComponent(s.title)}`}
              className={`shrink-0 rounded-full border border-(--color-gold-500)/25 bg-(--color-gold-500)/10 px-3.5 py-2 text-xs font-medium text-(--color-gold-400) transition-colors duration-150 hover:bg-(--color-gold-500)/20 ${focusRing}`}
            >
              Sing it
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
