"use client";

import { useEffect, useRef, useState } from "react";
import type { DiscoverySectionsDTO, SongDTO, SongFilterOptionsDTO, YouTubeVideoResultDTO } from "@gomok/shared";
import { api } from "@/lib/api";
import { errorMessage, formatDuration } from "@/lib/customerApi";
import { ErrorBox, ExplicitBadge, Pill } from "./ui";

type Size = "phone" | "kiosk";

const DISCOVERY_SECTIONS: { key: keyof DiscoverySectionsDTO; title: string }[] = [
  { key: "venuePicks", title: "Venue picks" },
  { key: "popularTonight", title: "Popular tonight" },
  { key: "recentlyAdded", title: "Recently added" },
  { key: "mostRequested", title: "Most requested" },
];

/**
 * Library search + filters, the "Discover" sections when the search box is
 * empty, and (when the venue has it enabled) YouTube online results for songs
 * that aren't in the library. Used by the customer request page and the
 * Request Station kiosk; `size` scales touch targets for the kiosk.
 */
export default function SongBrowser({
  size = "phone",
  initialQuery = "",
  onPick,
}: {
  size?: Size;
  initialQuery?: string;
  onPick: (song: SongDTO) => void;
}) {
  const kiosk = size === "kiosk";
  const [query, setQuery] = useState(initialQuery);
  const [genre, setGenre] = useState("");
  const [language, setLanguage] = useState("");
  const [filters, setFilters] = useState<SongFilterOptionsDTO | null>(null);
  const [results, setResults] = useState<SongDTO[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [discovery, setDiscovery] = useState<DiscoverySectionsDTO | null>(null);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [youtubeEnabled, setYoutubeEnabled] = useState(false);
  const [online, setOnline] = useState<{ query: string; results: YouTubeVideoResultDTO[] } | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [pickingVideo, setPickingVideo] = useState<string | null>(null);
  const searchSeq = useRef(0);

  const browsing = !query.trim() && !genre && !language;

  const loadDiscovery = () => {
    setDiscoveryError(null);
    api
      .get<DiscoverySectionsDTO>("/api/public/discovery")
      .then(setDiscovery)
      .catch((err) => setDiscoveryError(errorMessage(err)));
  };

  useEffect(() => {
    loadDiscovery();
    api
      .get<SongFilterOptionsDTO>("/api/songs/filter-options")
      .then(setFilters)
      .catch(() => setFilters(null));
    api
      .get<{ enabled: boolean }>("/api/songs/youtube-search?q=")
      .then((r) => setYoutubeEnabled(r.enabled))
      .catch(() => setYoutubeEnabled(false));
  }, []);

  // Debounced library search; ignores responses that arrive out of order.
  useEffect(() => {
    if (browsing) {
      setResults([]);
      setSearching(false);
      return;
    }
    const seq = ++searchSeq.current;
    const handle = setTimeout(() => {
      setSearching(true);
      setSearchError(null);
      const params = new URLSearchParams({ q: query.trim() });
      if (genre) params.set("genre", genre);
      if (language) params.set("language", language);
      api
        .get<{ songs: SongDTO[] }>(`/api/songs?${params.toString()}`)
        .then((r) => seq === searchSeq.current && setResults(r.songs))
        .catch((err) => {
          if (seq !== searchSeq.current) return;
          setResults([]);
          setSearchError(errorMessage(err));
        })
        .finally(() => seq === searchSeq.current && setSearching(false));
    }, 250);
    return () => clearTimeout(handle);
  }, [query, genre, language, browsing]);

  useEffect(() => {
    if (online && online.query !== query.trim()) setOnline(null);
  }, [query, online]);

  async function searchOnline() {
    const q = query.trim();
    if (!q) return;
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const r = await api.get<{ enabled: boolean; results: YouTubeVideoResultDTO[] }>(
        `/api/songs/youtube-search?q=${encodeURIComponent(q)}`
      );
      setYoutubeEnabled(r.enabled);
      setOnline({ query: q, results: r.results });
    } catch (err) {
      setOnlineError(errorMessage(err));
    } finally {
      setOnlineBusy(false);
    }
  }

  async function pickVideo(video: YouTubeVideoResultDTO) {
    setPickingVideo(video.videoId);
    setOnlineError(null);
    try {
      const r = await api.post<{ song: SongDTO }>("/api/songs/youtube-pick", { videoId: video.videoId });
      onPick(r.song);
    } catch (err) {
      setOnlineError(errorMessage(err));
    } finally {
      setPickingVideo(null);
    }
  }

  const hasFilters = filters && (filters.genres.length > 0 || filters.languages.length > 1);
  const selectClass = `min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 text-white outline-none focus:border-(--color-gold-500)/60 ${
    kiosk ? "px-4 py-4 text-lg" : "px-3 py-2 text-sm"
  }`;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <label htmlFor="song-search" className="sr-only">
          Search song or artist
        </label>
        <input
          id="song-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search song or artist…"
          autoComplete="off"
          className={`w-full rounded-2xl border border-white/10 bg-white/5 text-white placeholder:text-white/30 outline-none focus:border-(--color-gold-500)/60 ${
            kiosk ? "px-6 py-6 text-2xl" : "px-5 py-4 text-lg"
          }`}
        />
        {searching && (
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-white/30" aria-live="polite">
            Searching…
          </span>
        )}
      </div>

      {hasFilters && (
        <div className="flex gap-2">
          {filters.genres.length > 0 && (
            <select aria-label="Genre" value={genre} onChange={(e) => setGenre(e.target.value)} className={selectClass}>
              <option value="">All genres</option>
              {filters.genres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}
          {filters.languages.length > 1 && (
            <select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)} className={selectClass}>
              <option value="">All languages</option>
              {filters.languages.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {browsing ? (
        <div className="flex flex-col gap-5 pt-1">
          {discoveryError && <ErrorBox message={discoveryError} onRetry={loadDiscovery} />}
          {!discovery && !discoveryError && <p className="py-6 text-center text-sm text-white/30">Loading songs…</p>}
          {discovery &&
            DISCOVERY_SECTIONS.filter((s) => discovery[s.key].length > 0).map((s) => (
              <section key={s.key} aria-label={s.title}>
                <h2 className={`mb-2 font-semibold text-white/70 ${kiosk ? "text-xl" : "text-sm"}`}>{s.title}</h2>
                <ul className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1">
                  {discovery[s.key].map((song) => (
                    <li key={song.id} className="snap-start">
                      <button
                        onClick={() => onPick(song)}
                        className={`flex flex-col justify-between rounded-xl border border-white/10 bg-white/5 text-left active:bg-white/10 ${
                          kiosk ? "h-36 w-60 p-4" : "h-24 w-40 p-3"
                        }`}
                      >
                        <span className={`line-clamp-2 font-medium text-white ${kiosk ? "text-lg" : "text-sm"}`}>
                          {song.title}
                          {song.isExplicit && <ExplicitBadge />}
                        </span>
                        <span className={`truncate text-white/40 ${kiosk ? "text-base" : "text-xs"}`}>{song.artist}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          {discovery && DISCOVERY_SECTIONS.every((s) => discovery[s.key].length === 0) && (
            <p className="px-2 py-8 text-center text-sm text-white/30">Start typing to search the karaoke library.</p>
          )}
        </div>
      ) : (
        <>
          {searchError && <ErrorBox message={searchError} />}
          <ul className="space-y-2" aria-label="Search results">
            {results.map((song) => (
              <li key={song.id}>
                <SongRow song={song} kiosk={kiosk} onClick={() => onPick(song)} />
              </li>
            ))}
            {!searching && !searchError && results.length === 0 && (
              <li className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm text-white/40">
                No matches in our karaoke library{query.trim() ? <> for &quot;{query.trim()}&quot;</> : null}.
                {!youtubeEnabled && " Ask a staff member if you don't see your song."}
              </li>
            )}
          </ul>

          {youtubeEnabled && query.trim().length >= 2 && (
            <section aria-label="Online results" className="mt-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              {!online || online.query !== query.trim() ? (
                <button
                  onClick={searchOnline}
                  disabled={onlineBusy}
                  className={`w-full rounded-xl border border-white/15 text-white/80 active:bg-white/10 disabled:opacity-50 ${
                    kiosk ? "py-5 text-lg" : "py-3 text-sm"
                  }`}
                >
                  {onlineBusy ? "Searching online…" : <>Can&apos;t find it? Search online for &quot;{query.trim()}&quot;</>}
                </button>
              ) : (
                <>
                  <h2 className={`mb-2 font-semibold text-white/70 ${kiosk ? "text-xl" : "text-sm"}`}>Online results</h2>
                  {online.results.length === 0 ? (
                    <p className="py-3 text-center text-sm text-white/40">No online karaoke versions found.</p>
                  ) : (
                    <ul className="space-y-2">
                      {online.results.map((v) => (
                        <li key={v.videoId}>
                          <button
                            onClick={() => pickVideo(v)}
                            disabled={pickingVideo !== null}
                            className={`flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/5 text-left active:bg-white/10 disabled:opacity-60 ${
                              kiosk ? "p-4" : "p-2.5"
                            }`}
                          >
                            <Thumb url={v.thumbnailUrl} kiosk={kiosk} />
                            <span className="min-w-0 flex-1">
                              <span className={`line-clamp-2 font-medium text-white ${kiosk ? "text-lg" : "text-sm"}`}>{v.title}</span>
                              <span className={`block truncate text-white/40 ${kiosk ? "text-base" : "text-xs"}`}>
                                {v.channelTitle}
                                {formatDuration(v.durationSeconds) ? ` · ${formatDuration(v.durationSeconds)}` : ""}
                              </span>
                            </span>
                            <span className="shrink-0 text-xs text-(--color-gold-400)">
                              {pickingVideo === v.videoId ? "Adding…" : "Choose"}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
              {onlineError && <p className="mt-2 text-sm text-rose-400">{onlineError}</p>}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Thumb({ url, kiosk }: { url: string | null; kiosk: boolean }) {
  const [failed, setFailed] = useState(false);
  const cls = kiosk ? "h-16 w-28" : "h-11 w-16";
  if (!url || failed) return <span aria-hidden className={`${cls} shrink-0 rounded-lg bg-white/10`} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" onError={() => setFailed(true)} className={`${cls} shrink-0 rounded-lg object-cover`} />
  );
}

export function SongRow({ song, kiosk = false, onClick, action = "Request" }: { song: SongDTO; kiosk?: boolean; onClick: () => void; action?: string }) {
  const duration = formatDuration(song.durationSeconds);
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/5 text-left active:bg-white/10 ${
        kiosk ? "px-5 py-5" : "px-4 py-3"
      }`}
    >
      {song.source === "ONLINE_APPROVED" && <Thumb url={song.thumbnailUrl} kiosk={kiosk} />}
      <span className="min-w-0 flex-1">
        <span className={`flex items-center font-medium text-white ${kiosk ? "text-xl" : ""}`}>
          <span className="truncate">{song.title}</span>
          {song.isExplicit && <ExplicitBadge />}
        </span>
        <span className={`block truncate text-white/40 ${kiosk ? "text-base" : "text-sm"}`}>
          {song.artist}
          {song.genre ? ` · ${song.genre}` : ""}
          {duration ? ` · ${duration}` : ""}
        </span>
      </span>
      {song.source === "ONLINE_APPROVED" && <Pill>Online</Pill>}
      <span
        className={`shrink-0 rounded-full bg-(--color-gold-500)/15 font-medium text-(--color-gold-400) ${
          kiosk ? "px-4 py-2 text-base" : "px-3 py-1 text-xs"
        }`}
      >
        {action}
      </span>
    </button>
  );
}
