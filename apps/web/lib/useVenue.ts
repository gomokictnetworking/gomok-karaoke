"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

interface VenuePublicInfo {
  id: string;
  slug: string;
  name: string;
}

/** Phase 1 ships one venue per install; this resolves it once and caches it for the tab. */
export function useVenue() {
  const [venue, setVenue] = useState<VenuePublicInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<VenuePublicInfo>("/api/public/venue")
      .then((v) => !cancelled && setVenue(v))
      .catch((err) => !cancelled && setError(err.message ?? "Could not reach the karaoke server"));
    return () => {
      cancelled = true;
    };
  }, []);

  return { venue, error };
}
