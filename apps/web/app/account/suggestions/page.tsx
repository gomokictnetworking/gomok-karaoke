"use client";

import { useState } from "react";
import type { CustomerDTO, SongSuggestionDTO } from "@gomok/shared";
import AccountShell from "@/components/customer/AccountShell";
import {
  Card,
  FieldError,
  Notice,
  Pill,
  SectionTitle,
  SkeletonList,
  ErrorBox,
  cardClass,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "@/components/customer/ui";
import { IconLightbulb } from "@/components/customer/icons";
import { api } from "@/lib/api";
import { SUGGESTION_STATUS_LABELS, errorMessage, formatDate, useApiData } from "@/lib/customerApi";

export default function SuggestionsPage() {
  return (
    <AccountShell title="Suggest a song" requireSignIn={false}>
      {(customer) => <Suggestions customer={customer} />}
    </AccountShell>
  );
}

function Suggestions({ customer }: { customer: CustomerDTO | null }) {
  const mine = useApiData<{ suggestions: SongSuggestionDTO[] }>(customer ? "/api/customer/suggestions/mine" : null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<SongSuggestionDTO | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !artist.trim()) {
      setError("Enter both the song title and the artist.");
      return;
    }
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      const res = await api.post<SongSuggestionDTO>("/api/customer/suggestions", {
        title: title.trim(),
        artist: artist.trim(),
        ...(customer?.name ? { singerName: customer.name.slice(0, 60) } : {}),
      });
      setSent(res);
      setTitle("");
      setArtist("");
      if (customer) mine.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <p className="mb-5 text-sm text-white/50">
          Can&apos;t find a song in the library? Tell the venue and they&apos;ll look at adding it.
        </p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="sugg-title" className={labelClass}>
              Song title
            </label>
            <input id="sugg-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={inputClass} />
          </div>
          <div>
            <label htmlFor="sugg-artist" className={labelClass}>
              Artist
            </label>
            <input id="sugg-artist" value={artist} onChange={(e) => setArtist(e.target.value)} maxLength={200} className={inputClass} />
          </div>
          {error && <FieldError>{error}</FieldError>}
          {sent && (
            <Notice>
              Thanks! &quot;{sent.title}&quot; is on the venue&apos;s list
              {sent.uniqueCustomerCount > 1 ? ` - ${sent.uniqueCustomerCount} people have asked for it` : ""}.
            </Notice>
          )}
          <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
            {busy ? "Sending…" : "Send suggestion"}
          </button>
        </form>
      </Card>

      {customer ? (
        <section>
          <SectionTitle>Your suggestions</SectionTitle>
          {mine.error && !mine.data ? (
            <ErrorBox message={mine.error} onRetry={mine.reload} />
          ) : !mine.data ? (
            <SkeletonList rows={2} label="Loading your suggestions" />
          ) : mine.data.suggestions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center text-sm text-white/40">
              You haven&apos;t suggested any songs yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {mine.data.suggestions.map((s) => (
                <li key={s.id} className={`${cardClass} flex items-center gap-3 p-4`}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-white/40">
                    <IconLightbulb className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-white">{s.title}</div>
                    <div className="truncate text-sm text-white/40">
                      {s.artist} · {formatDate(s.latestSuggestionAt)}
                    </div>
                  </div>
                  <Pill tone={s.status === "ADDED" ? "green" : s.status === "APPROVED" ? "gold" : "default"}>
                    {SUGGESTION_STATUS_LABELS[s.status] ?? s.status}
                  </Pill>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <p className="text-center text-sm text-white/40">
          <a href="/account?next=/account/suggestions" className="text-(--color-gold-400) underline underline-offset-4">
            Sign in
          </a>{" "}
          to track your suggestions and get told when they&apos;re added.
        </p>
      )}
    </div>
  );
}
