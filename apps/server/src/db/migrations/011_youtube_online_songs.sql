-- Online discovery: customer search falls back to a live YouTube search
-- when a song isn't in the local library, and a picked result queues and
-- plays through the existing player via YouTube's own embedded IFrame
-- player - streamed live from YouTube, never downloaded or ripped into the
-- local library (see docs/PHASE_4_5_YOUTUBE_ONLINE_DISCOVERY.md for the
-- legal/ToS reasoning: downloading YouTube content would violate YouTube's
-- Terms of Service and still wouldn't grant the public-performance rights a
-- commercial venue needs - that requires separate PRO licensing, e.g.
-- ASCAP/BMI/PRS/COSON - independent of anything this system can do).
--
-- This deliberately reuses the existing songs/song_versions/media_files/
-- queue pipeline rather than a parallel system: songs.source already had an
-- unused 'ONLINE_APPROVED' value anticipating exactly this (see
-- songService.ts's SOURCE_RANK, which already ranks it last), and
-- queueService/versionService/DisplayClient already branch on
-- song_versions.kind - a YouTube-sourced song is just a normal song whose
-- one version has kind = 'YOUTUBE_STREAM' and whose media_files row has no
-- real file on disk (file_path holds the YouTube video ID instead of a path
-- under MEDIA_ROOT).

alter type media_kind add value if not exists 'YOUTUBE_STREAM';
alter type version_kind add value if not exists 'YOUTUBE_STREAM';

-- Result thumbnail, captured once at pick-time from YouTube's own metadata.
-- Nullable and only ever populated for source = 'ONLINE_APPROVED' songs -
-- the uploaded local library has no equivalent "cover art" concept today.
alter table songs add column if not exists thumbnail_url text;
