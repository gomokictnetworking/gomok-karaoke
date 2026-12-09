var require_versionService = __commonJS({
  "../server/dist/services/versionService.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.versionService = void 0;
    exports2.toVersionDTO = toVersionDTO;
    var node_fs_12 = __importDefault2(require("node:fs"));
    var shared_1 = require_dist5();
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var env_12 = require_env();
    var validation_1 = require_validation2();
    var logger_12 = require_logger();
    var VERSION_SELECT = `
  select
    sv.*,
    coalesce(bool_or(mf.kind = 'VIDEO'), false) as has_video,
    coalesce(bool_or(mf.kind in ('AUDIO_INSTRUMENTAL', 'AUDIO_ORIGINAL')), false) as has_instrumental,
    coalesce(bool_or(mf.kind = 'AUDIO_GUIDE_VOCAL'), false) as has_guide_vocal,
    coalesce(bool_or(mf.kind = 'AUDIO_LEAD_VOCAL'), false) as has_lead_vocal,
    max(mf.file_path) filter (where mf.kind = 'YOUTUBE_STREAM') as youtube_video_id,
    ly.format as lyrics_format,
    ly.content as lyrics_content
  from song_versions sv
  left join media_files mf on mf.version_id = sv.id
  left join lyrics ly on ly.song_version_id = sv.id
`;
    var VERSION_GROUP_BY = "group by sv.id, ly.id";
    function toVersionDTO(row) {
      const cueCount = row.lyrics_format === "LRC" ? (0, shared_1.parseLrc)(row.lyrics_content ?? "").length : 0;
      return {
        id: row.id,
        songId: row.song_id,
        label: row.label,
        kind: row.kind,
        isDefault: row.is_default,
        keyShiftCapable: row.key_shift_capable,
        sortOrder: row.sort_order,
        hasVideo: row.has_video,
        hasInstrumental: row.has_instrumental,
        hasGuideVocal: row.has_guide_vocal,
        hasLeadVocal: row.has_lead_vocal,
        hasLyrics: !!row.lyrics_format,
        lyricsFormat: row.lyrics_format,
        cueCount,
        youtubeVideoId: row.youtube_video_id
      };
    }
    exports2.versionService = {
      async listForSong(songId) {
        const { rows } = await pool_12.pool.query(`${VERSION_SELECT} where sv.song_id = $1 ${VERSION_GROUP_BY} order by sv.sort_order asc, sv.created_at asc`, [songId]);
        return rows.map(toVersionDTO);
      },
      async getById(versionId) {
        const { rows } = await pool_12.pool.query(`${VERSION_SELECT} where sv.id = $1 ${VERSION_GROUP_BY}`, [versionId]);
        return rows[0] ? toVersionDTO(rows[0]) : null;
      },
      /** Raw row (not the DTO) - services that need is_default/kind/key_shift_capable without the media/lyrics join cost. */
      async getRawById(versionId) {
        const { rows } = await pool_12.pool.query("select id, song_id, kind, is_default, key_shift_capable from song_versions where id = $1", [versionId]);
        return rows[0] ?? null;
      },
      async getDefaultForSong(songId) {
        const { rows } = await pool_12.pool.query("select id from song_versions where song_id = $1 and is_default = true limit 1", [songId]);
        return rows[0] ?? null;
      },
      async create(songId, input) {
        const songResult = await pool_12.pool.query("select id from songs where id = $1", [songId]);
        if (!songResult.rows[0])
          throw new errors_1.NotFoundError("Song");
        const id = await (0, pool_12.withTransaction)(async (client) => {
          const existingCount = await client.query("select count(*)::int as n from song_versions where song_id = $1", [songId]);
          const makeDefault = input.isDefault ?? existingCount.rows[0].n === 0;
          if (makeDefault) {
            await client.query("update song_versions set is_default = false where song_id = $1", [songId]);
          }
          const { rows: orderRows } = await client.query("select coalesce(max(sort_order), -1) + 1 as next from song_versions where song_id = $1", [
            songId
          ]);
          const keyShiftCapable = input.kind === "VIDEO_KARAOKE" ? false : input.keyShiftCapable ?? true;
          const { rows } = await client.query(`insert into song_versions (song_id, label, kind, is_default, key_shift_capable, sort_order)
         values ($1, $2, $3, $4, $5, $6) returning id`, [songId, input.label.trim(), input.kind, makeDefault, keyShiftCapable, orderRows[0].next]);
          return rows[0].id;
        });
        return await this.getById(id);
      },
      async update(versionId, patch) {
        const existing = await this.getRawById(versionId);
        if (!existing)
          throw new errors_1.NotFoundError("Song version");
        await (0, pool_12.withTransaction)(async (client) => {
          if (patch.isDefault === true) {
            await client.query("update song_versions set is_default = false where song_id = $1", [existing.song_id]);
          }
          if (patch.isDefault === false && existing.is_default) {
            throw new errors_1.ValidationError("Every song needs exactly one default version - set a different version as default instead of unsetting this one.");
          }
          const fields = [];
          const values = [];
          let i = 1;
          if (patch.label !== void 0) {
            fields.push(`label = $${i++}`);
            values.push(patch.label.trim());
          }
          if (patch.isDefault !== void 0) {
            fields.push(`is_default = $${i++}`);
            values.push(patch.isDefault);
          }
          if (patch.keyShiftCapable !== void 0) {
            if (existing.kind === "VIDEO_KARAOKE" && patch.keyShiftCapable) {
              throw new errors_1.ValidationError("A karaoke-video version can't offer key shifting - only audio-based versions can.");
            }
            fields.push(`key_shift_capable = $${i++}`);
            values.push(patch.keyShiftCapable);
          }
          if (patch.sortOrder !== void 0) {
            fields.push(`sort_order = $${i++}`);
            values.push(patch.sortOrder);
          }
          if (fields.length === 0)
            return;
          values.push(versionId);
          await client.query(`update song_versions set ${fields.join(", ")} where id = $${i}`, values);
        });
        return await this.getById(versionId);
      },
      async delete(versionId) {
        const existing = await this.getRawById(versionId);
        if (!existing)
          throw new errors_1.NotFoundError("Song version");
        const totalVersions = await pool_12.pool.query("select count(*)::int as n from song_versions where song_id = $1", [existing.song_id]);
        if (totalVersions.rows[0].n <= 1) {
          throw new errors_1.ConflictError("Can't delete a song's only version - delete the song itself instead, or add another version first.");
        }
        const inUse = await pool_12.pool.query("select 1 from queue where song_version_id = $1 and status in ('PENDING','PLAYING') limit 1", [versionId]);
        if (inUse.rows.length > 0) {
          throw new errors_1.ConflictError("This version is currently queued or playing - remove it from the queue before deleting it.");
        }
        const mediaFiles = await pool_12.pool.query("select file_path from media_files where version_id = $1 and kind != 'YOUTUBE_STREAM'", [versionId]);
        await (0, pool_12.withTransaction)(async (client) => {
          await client.query("delete from song_versions where id = $1", [versionId]);
          if (existing.is_default) {
            const { rows: next } = await client.query("select id from song_versions where song_id = $1 order by sort_order asc limit 1", [existing.song_id]);
            if (next[0])
              await client.query("update song_versions set is_default = true where id = $1", [next[0].id]);
          }
        });
        for (const m of mediaFiles.rows) {
          try {
            await node_fs_12.default.promises.unlink((0, validation_1.resolveWithin)(env_12.env.mediaRoot, m.file_path));
          } catch (err) {
            logger_12.logger.warn("failed to delete version media from disk", { error: String(err), filePath: m.file_path });
          }
        }
      },
      /**
       * Legacy-upload compatibility: the original (pre-1.3) "Upload video" /
       * media route didn't know about versions at all. Rather than break it (or
       * force every caller to pass a versionId), it finds-or-creates the
       * obvious version for a given media kind - e.g. a VIDEO upload always
       * lands on the song's VIDEO_KARAOKE version, creating one if this is the
       * song's first ever media. AUDIO_GUIDE_VOCAL/AUDIO_LEAD_VOCAL are
       * deliberately excluded (see admin.routes.ts) - a stem only makes sense
       * attached to an *existing* instrumental version, never auto-created.
       */
      async resolveOrCreateForLegacyUpload(client, songId, mediaKind) {
        const targetKind = mediaKind === "VIDEO" ? "VIDEO_KARAOKE" : "AUDIO_INSTRUMENTAL";
        const { rows: existing } = await client.query("select id from song_versions where song_id = $1 and kind = $2 order by sort_order asc limit 1", [songId, targetKind]);
        if (existing[0])
          return existing[0].id;
        const { rows: countRows } = await client.query("select count(*)::int as n from song_versions where song_id = $1", [songId]);
        const isDefault = countRows[0].n === 0;
        if (isDefault)
          await client.query("update song_versions set is_default = false where song_id = $1", [songId]);
        const { rows: orderRows } = await client.query("select coalesce(max(sort_order), -1) + 1 as next from song_versions where song_id = $1", [
          songId
        ]);
        const label = targetKind === "VIDEO_KARAOKE" ? "Karaoke Video" : "Instrumental";
        const keyShiftCapable = targetKind === "AUDIO_INSTRUMENTAL";
        const { rows } = await client.query(`insert into song_versions (song_id, label, kind, is_default, key_shift_capable, sort_order)
       values ($1, $2, $3, $4, $5, $6) returning id`, [songId, label, targetKind, isDefault, keyShiftCapable, orderRows[0].next]);
        return rows[0].id;
      }
    };
  }
});

