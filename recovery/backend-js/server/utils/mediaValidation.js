var require_mediaValidation = __commonJS({
  "../server/dist/utils/mediaValidation.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.MEDIA_KIND_SPECS = void 0;
    exports2.hasDangerousExtension = hasDangerousExtension;
    exports2.validateMediaFile = validateMediaFile;
    var node_path_12 = __importDefault2(require("node:path"));
    exports2.MEDIA_KIND_SPECS = {
      VIDEO: {
        extensions: [".mp4", ".webm", ".mov", ".mkv", ".m4v"],
        mimePrefixes: ["video/"],
        maxBytes: 2 * 1024 * 1024 * 1024,
        // 2GB - a full karaoke video track
        label: "video"
      },
      AUDIO_INSTRUMENTAL: {
        extensions: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"],
        mimePrefixes: ["audio/"],
        maxBytes: 300 * 1024 * 1024,
        // 300MB - generous for a lossless instrumental track
        label: "instrumental audio"
      },
      AUDIO_ORIGINAL: {
        extensions: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"],
        mimePrefixes: ["audio/"],
        maxBytes: 300 * 1024 * 1024,
        label: "original audio"
      },
      // Phase 1.3 item 5: real pre-separated stems a venue already owns. No AI
      // separation is performed by this system - these are plain uploads, like
      // any other audio media kind.
      AUDIO_GUIDE_VOCAL: {
        extensions: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"],
        mimePrefixes: ["audio/"],
        maxBytes: 300 * 1024 * 1024,
        label: "guide vocal audio"
      },
      AUDIO_LEAD_VOCAL: {
        extensions: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"],
        mimePrefixes: ["audio/"],
        maxBytes: 300 * 1024 * 1024,
        label: "lead vocal audio"
      },
      LYRICS_LRC: {
        extensions: [".lrc"],
        mimeExact: ["text/plain", "application/octet-stream"],
        // browsers don't have a real .lrc mimetype
        maxBytes: 2 * 1024 * 1024,
        // 2MB - lyrics files are tiny; this is already generous
        label: "LRC lyrics"
      },
      LYRICS_TXT: {
        extensions: [".txt"],
        mimeExact: ["text/plain", "application/octet-stream"],
        maxBytes: 2 * 1024 * 1024,
        label: "plain-text lyrics"
      },
      PROMO_IMAGE: {
        extensions: [".jpg", ".jpeg", ".png", ".webp", ".gif"],
        mimePrefixes: ["image/"],
        maxBytes: 20 * 1024 * 1024,
        // 20MB - a TV-resolution promo image, generously capped
        label: "promotional image"
      },
      PROMO_VIDEO: {
        extensions: [".mp4", ".webm", ".mov", ".m4v"],
        mimePrefixes: ["video/"],
        maxBytes: 500 * 1024 * 1024,
        // 500MB - a short idle-screen promo clip, not a full karaoke track
        label: "promotional video"
      }
    };
    var DANGEROUS_EXTENSIONS = /* @__PURE__ */ new Set([
      ".exe",
      ".dll",
      ".msi",
      ".bat",
      ".cmd",
      ".com",
      ".scr",
      ".ps1",
      ".vbs",
      ".sh",
      ".bash",
      ".php",
      ".phtml",
      ".js",
      ".mjs",
      ".cjs",
      ".jar",
      ".py",
      ".rb",
      ".pl",
      ".html",
      ".htm",
      ".svg",
      ".xml",
      ".asp",
      ".aspx",
      ".jsp"
    ]);
    function hasDangerousExtension(originalName) {
      return DANGEROUS_EXTENSIONS.has(node_path_12.default.extname(originalName).toLowerCase());
    }
    function validateMediaFile(kind, file) {
      const spec = exports2.MEDIA_KIND_SPECS[kind];
      if (!spec)
        return { ok: false, reason: `Unknown media kind: ${kind}` };
      const ext = node_path_12.default.extname(file.originalname).toLowerCase();
      if (!spec.extensions.includes(ext)) {
        return { ok: false, reason: `${spec.label} uploads must be one of: ${spec.extensions.join(", ")}` };
      }
      const mimeOk = (spec.mimePrefixes?.some((p) => file.mimetype.startsWith(p)) ?? false) || (spec.mimeExact?.includes(file.mimetype) ?? false);
      if (!mimeOk) {
        return { ok: false, reason: `File content doesn't look like ${spec.label} (unexpected type: ${file.mimetype})` };
      }
      if (file.size > spec.maxBytes) {
        return { ok: false, reason: `${spec.label} uploads are limited to ${Math.round(spec.maxBytes / (1024 * 1024))}MB` };
      }
      if (file.size === 0) {
        return { ok: false, reason: "Uploaded file is empty" };
      }
      return { ok: true };
    }
  }
});

