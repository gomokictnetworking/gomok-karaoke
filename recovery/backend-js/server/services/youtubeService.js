var require_youtubeService = __commonJS({
  "../server/dist/services/youtubeService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.youtubeService = void 0;
    var env_12 = require_env();
    var logger_12 = require_logger();
    var SEARCH_URL = "https://www.googleapis.com/youtube/v3/search";
    var VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos";
    var FETCH_TIMEOUT_MS = 6e3;
    function parseIsoDuration(iso) {
      if (!iso)
        return null;
      const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
      if (!match)
        return null;
      const hours = Number(match[1] ?? 0);
      const minutes = Number(match[2] ?? 0);
      const seconds = Number(match[3] ?? 0);
      const total = hours * 3600 + minutes * 60 + seconds;
      return total > 0 ? total : null;
    }
    async function fetchJson(url, params) {
      const qs = new URLSearchParams({ ...params, key: env_12.env.youtubeApiKey });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(`${url}?${qs.toString()}`, { signal: controller.signal });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          throw new Error(`YouTube API ${res.status}: ${body.slice(0, 300)}`);
        }
        return res.json();
      } finally {
        clearTimeout(timeout);
      }
    }
    var STUB_VIDEO_IDS = ["stubtest001", "stubtest002", "stubtest003"];
    function stubSearchResults(query) {
      return STUB_VIDEO_IDS.map((videoId, i) => ({
        videoId,
        title: `${query} (Karaoke Instrumental) [Stub Result ${i + 1}]`,
        channelTitle: "Stub Karaoke Channel",
        thumbnailUrl: `https://img.example.invalid/stub-thumb-${i + 1}.jpg`,
        durationSeconds: 180 + i * 20
      }));
    }
    function stubVerifiedVideo(videoId) {
      if (!STUB_VIDEO_IDS.includes(videoId))
        return null;
      const i = STUB_VIDEO_IDS.indexOf(videoId);
      return {
        videoId,
        title: `Stub Karaoke Song ${i + 1} [Stub Result]`,
        channelTitle: "Stub Karaoke Channel",
        thumbnailUrl: `https://img.example.invalid/stub-thumb-${i + 1}.jpg`,
        durationSeconds: 180 + i * 20
      };
    }
    function toResult(item) {
      return {
        videoId: item.id,
        title: item.snippet.title,
        channelTitle: item.snippet.channelTitle,
        thumbnailUrl: item.snippet.thumbnails?.medium?.url ?? item.snippet.thumbnails?.default?.url ?? "",
        durationSeconds: parseIsoDuration(item.contentDetails?.duration)
      };
    }
    exports2.youtubeService = {
      isEnabled() {
        return !!env_12.env.youtubeApiKey;
      },
      /**
       * Two-step lookup: search.list finds candidate videos (it alone can't
       * return duration/embeddable status), then one batched videos.list call
       * fills those in and lets non-embeddable results be filtered out - a
       * result a customer could pick but that would then fail to actually play
       * on the TV is worse than not showing it at all.
       */
      async search(query, limit = 8) {
        if (!this.isEnabled())
          return [];
        const trimmed = query.trim();
        if (!trimmed)
          return [];
        if (env_12.env.youtubeSearchStub)
          return stubSearchResults(trimmed);
        try {
          const searchJson = await fetchJson(SEARCH_URL, {
            part: "snippet",
            type: "video",
            videoEmbeddable: "true",
            maxResults: String(Math.min(limit, 10)),
            safeSearch: "moderate",
            // videoCategoryId 10 = "Music" - narrows results toward actual
            // songs/performances rather than unrelated commentary/vlogs that
            // happen to match the title text.
            videoCategoryId: "10",
            q: `${trimmed} karaoke`
          });
          const ids = (searchJson.items ?? []).map((it) => it.id?.videoId).filter(Boolean);
          if (ids.length === 0)
            return [];
          const videosJson = await fetchJson(VIDEOS_URL, {
            part: "snippet,contentDetails,status",
            id: ids.join(",")
          });
          const items = videosJson.items ?? [];
          return items.filter((it) => it.status?.embeddable !== false).map(toResult);
        } catch (err) {
          logger_12.logger.warn("YouTube search failed - degrading to no online results", { error: String(err), query: trimmed });
          return [];
        }
      },
      /**
       * Re-fetches a single video's metadata server-side by its ID, rather than
       * trusting whatever title/channel/thumbnail a client echoes back from a
       * search result - a customer's browser is not a source of truth for text
       * that ends up on the operator dashboard and the venue's TV. Returns null
       * for a video that no longer exists, isn't embeddable, or on any
       * API/network failure - callers turn that into "can't queue this one"
       * rather than inventing placeholder metadata.
       */
      async getVerifiedVideo(videoId) {
        if (!this.isEnabled())
          return null;
        if (!/^[\w-]{6,20}$/.test(videoId))
          return null;
        if (env_12.env.youtubeSearchStub)
          return stubVerifiedVideo(videoId);
        try {
          const videosJson = await fetchJson(VIDEOS_URL, { part: "snippet,contentDetails,status", id: videoId });
          const item = (videosJson.items ?? [])[0];
          if (!item || item.status?.embeddable === false)
            return null;
          return toResult(item);
        } catch (err) {
          logger_12.logger.warn("YouTube video verification failed", { error: String(err), videoId });
          return null;
        }
      }
    };
  }
});

