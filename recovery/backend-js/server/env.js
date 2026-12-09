var require_env = __commonJS({
  "../server/dist/env.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.isProduction = exports2.env = void 0;
    require_config();
    var node_path_12 = __importDefault2(require("node:path"));
    function required(name, fallback) {
      const value = process.env[name] ?? fallback;
      if (value === void 0) {
        throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and fill it in.`);
      }
      return value;
    }
    exports2.env = {
      nodeEnv: process.env.NODE_ENV ?? "development",
      port: Number(process.env.PORT ?? 4e3),
      databaseUrl: required("DATABASE_URL"),
      jwtSecret: required("JWT_SECRET", "dev-only-insecure-secret"),
      mediaRoot: node_path_12.default.resolve(process.cwd(), process.env.MEDIA_ROOT ?? "./media"),
      // Phase 1 final closure (Category 10 "Logs"): rotating structured log
      // files, separate from the media library so backup/restore and retention
      // policies for the two can differ.
      logsRoot: node_path_12.default.resolve(process.cwd(), process.env.LOGS_ROOT ?? "./logs"),
      webOrigins: (process.env.WEB_ORIGINS ?? "http://localhost:3000").split(",").map((s) => s.trim()).filter(Boolean),
      // Phase 2C.2 closure: OFF by default, matching the documented default
      // deployment (the Express process directly on a venue's own LAN, no
      // reverse proxy - see middleware/rateLimit.ts's existing warning about
      // req.ip spoofing). Set TRUST_PROXY=1 only for the DEPLOYMENT.md-
      // documented optional reverse-proxy/HTTPS path, where exactly one hop
      // (the proxy) is trusted to set X-Forwarded-Proto/X-Forwarded-For
      // truthfully. See index.ts for where this is applied.
      trustProxy: process.env.TRUST_PROXY === "1" || process.env.TRUST_PROXY === "true",
      // Phase 2B (AI vocal separation): OFF by default - the real pipeline
      // (apps/server/scripts/separate_vocals.py) runs Demucs for real and
      // needs internet access on first use to fetch its pretrained model. Set
      // to 1 ONLY for automated tests / sandboxes with no internet access,
      // where it swaps in a fast, clearly-labeled ffmpeg-based placeholder
      // that exercises the job pipeline without real separation - see that
      // script's docstring and docs/PHASE_2B_AI_VOCAL_SEPARATION.md. Never set
      // this in a real venue deployment.
      aiSeparationStub: process.env.AI_SEPARATION_STUB === "1" || process.env.AI_SEPARATION_STUB === "true",
      pythonExecutable: process.env.PYTHON_EXECUTABLE ?? "python3",
      // Phase 4 (GOMOK Fleet): fully optional venue-side "phone home" client -
      // see services/fleetCheckinService.ts for the hard non-blocking/opt-in
      // guarantee this is built around. Unset (the default) means this venue
      // install never talks to apps/fleet and behaves exactly as it always
      // has. All three of these must be set together (they're issued as a set
      // when a fleet admin registers this venue from the fleet console) -
      // fleetCheckinService treats any of them being missing as "disabled".
      fleetApiUrl: process.env.FLEET_API_URL || null,
      fleetInstallId: process.env.FLEET_INSTALL_ID || null,
      fleetApiKey: process.env.FLEET_API_KEY || null,
      fleetCheckinIntervalMs: Number(process.env.FLEET_CHECKIN_INTERVAL_MS ?? 4 * 60 * 60 * 1e3),
      // Delay before the very first checkin attempt after startup (default 15s
      // - see fleetCheckinService.ts). Only overridden by automated tests, so
      // they don't need to wait out the production default to exercise this
      // path; never a reason to change it for a real venue deployment.
      fleetCheckinInitialDelayMs: Number(process.env.FLEET_CHECKIN_INITIAL_DELAY_MS ?? 15e3),
      appVersion: process.env.npm_package_version ?? "0.1.0",
      // Windows-pilot follow-up fix: lets the desktop shell (apps/desktop) find-
      // or-create a display row for its OWN built-in second-screen window (see
      // admin.routes.ts POST /api/admin/displays/self) without an admin login,
      // which the Console deliberately never has. Generated once per install by
      // the desktop shell itself (same lifecycle as JWT_SECRET) and passed to
      // this process as an env var - unset (the default, e.g. a hosted/SaaS
      // deployment with no desktop shell in front of it) disables the endpoint
      // entirely rather than accepting an empty/guessable secret.
      desktopShellSecret: process.env.DESKTOP_SHELL_SECRET || null,
      // Online discovery (YouTube search-and-queue): unset (the default) turns
      // the whole feature off - GET /api/songs/youtube-search always answers
      // { enabled: false, results: [] } and POST /api/songs/youtube-pick is
      // refused, so a venue that never sets this up keeps working exactly as
      // before, matching the local-first "online is a supplement, never a
      // requirement" principle. Get a key from console.cloud.google.com (enable
      // "YouTube Data API v3", create an API key) - see
      // docs/PHASE_4_5_YOUTUBE_ONLINE_DISCOVERY.md.
      youtubeApiKey: process.env.YOUTUBE_API_KEY || null,
      // Sandbox/test-only, same pattern as AI_SEPARATION_STUB above: swaps
      // youtubeService's real Data API v3 calls for fast, deterministic fake
      // results so the E2E suite can exercise the *entire* real pipeline
      // (search -> pick -> verify -> queue -> operator dashboard -> display
      // snapshot) with real HTTP calls to the real server, without a live
      // YouTube API key or any real network access. Every stub result's title
      // is clearly labeled "(Stub Result)" so it can never be mistaken for a
      // real YouTube video. Never set this in a real venue deployment -
      // youtubeApiKey being set is still required either way, so a venue that
      // never sets YOUTUBE_API_KEY is completely unaffected by this flag.
      youtubeSearchStub: process.env.YOUTUBE_SEARCH_STUB === "1" || process.env.YOUTUBE_SEARCH_STUB === "true"
    };
    exports2.isProduction = exports2.env.nodeEnv === "production";
  }
});

