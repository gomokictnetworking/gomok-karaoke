import path from "node:path";

/**
 * Upload validation per media kind: extension allowlist, MIME sanity check
 * and a size cap sized for what that kind of file realistically is.
 */
export interface MediaKindSpec {
  extensions: string[];
  mimePrefixes?: string[];
  mimeExact?: string[];
  maxBytes: number;
  label: string;
}

export type UploadMediaKind =
  | "VIDEO"
  | "AUDIO_INSTRUMENTAL"
  | "AUDIO_ORIGINAL"
  | "AUDIO_GUIDE_VOCAL"
  | "AUDIO_LEAD_VOCAL"
  | "LYRICS_LRC"
  | "LYRICS_TXT"
  | "PROMO_IMAGE"
  | "PROMO_VIDEO";

export const MEDIA_KIND_SPECS: Record<UploadMediaKind, MediaKindSpec> = {
  VIDEO: {
    extensions: [".mp4", ".webm", ".mov", ".mkv", ".m4v"],
    mimePrefixes: ["video/"],
    maxBytes: 2 * 1024 * 1024 * 1024, // 2GB - a full karaoke video track
    label: "video",
  },
  AUDIO_INSTRUMENTAL: {
    extensions: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"],
    mimePrefixes: ["audio/"],
    maxBytes: 300 * 1024 * 1024, // 300MB - generous for a lossless instrumental track
    label: "instrumental audio",
  },
  AUDIO_ORIGINAL: {
    extensions: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"],
    mimePrefixes: ["audio/"],
    maxBytes: 300 * 1024 * 1024,
    label: "original audio",
  },
  // Phase 1.3 item 5: real pre-separated stems a venue already owns. No AI
  // separation is performed by this system - these are plain uploads, like
  // any other audio media kind.
  AUDIO_GUIDE_VOCAL: {
    extensions: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"],
    mimePrefixes: ["audio/"],
    maxBytes: 300 * 1024 * 1024,
    label: "guide vocal audio",
  },
  AUDIO_LEAD_VOCAL: {
    extensions: [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"],
    mimePrefixes: ["audio/"],
    maxBytes: 300 * 1024 * 1024,
    label: "lead vocal audio",
  },
  LYRICS_LRC: {
    extensions: [".lrc"],
    mimeExact: ["text/plain", "application/octet-stream"], // browsers don't have a real .lrc mimetype
    maxBytes: 2 * 1024 * 1024, // 2MB - lyrics files are tiny; this is already generous
    label: "LRC lyrics",
  },
  LYRICS_TXT: {
    extensions: [".txt"],
    mimeExact: ["text/plain", "application/octet-stream"],
    maxBytes: 2 * 1024 * 1024,
    label: "plain-text lyrics",
  },
  PROMO_IMAGE: {
    extensions: [".jpg", ".jpeg", ".png", ".webp", ".gif"],
    mimePrefixes: ["image/"],
    maxBytes: 20 * 1024 * 1024, // 20MB - a TV-resolution promo image, generously capped
    label: "promotional image",
  },
  PROMO_VIDEO: {
    extensions: [".mp4", ".webm", ".mov", ".m4v"],
    mimePrefixes: ["video/"],
    maxBytes: 500 * 1024 * 1024, // 500MB - a short idle-screen promo clip, not a full karaoke track
    label: "promotional video",
  },
};

const DANGEROUS_EXTENSIONS = new Set([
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
  ".jsp",
]);

export function hasDangerousExtension(originalName: string): boolean {
  return DANGEROUS_EXTENSIONS.has(path.extname(originalName).toLowerCase());
}

/** The subset of a multer file this check looks at. */
export interface UploadedFileInfo {
  originalname: string;
  mimetype: string;
  size: number;
}

export type MediaValidationResult = { ok: true } | { ok: false; reason: string };

export function validateMediaFile(kind: string, file: UploadedFileInfo): MediaValidationResult {
  const spec: MediaKindSpec | undefined = MEDIA_KIND_SPECS[kind as UploadMediaKind];
  if (!spec) return { ok: false, reason: `Unknown media kind: ${kind}` };

  const ext = path.extname(file.originalname).toLowerCase();
  if (!spec.extensions.includes(ext)) {
    return { ok: false, reason: `${spec.label} uploads must be one of: ${spec.extensions.join(", ")}` };
  }

  const mimeOk =
    (spec.mimePrefixes?.some((p) => file.mimetype.startsWith(p)) ?? false) || (spec.mimeExact?.includes(file.mimetype) ?? false);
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
