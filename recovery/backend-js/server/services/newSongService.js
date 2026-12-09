var require_newSongService = __commonJS({
  "../server/dist/services/newSongService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.newSongService = void 0;
    var pool_12 = require_pool();
    var songService_1 = require_songService();
    var notificationService_1 = require_notificationService();
    var errors_1 = require_errors();
    var NEW_SONG_WINDOW_DAYS = 14;
    var NEW_SONG_LIST_LIMIT = 60;
    exports2.newSongService = {
      /**
       * Songs added to this venue's tenant library within the discovery window,
       * newest first - what the customer app's "New Songs" section renders
       * directly. isNew is always true here by construction (that's the whole
       * filter), but it's still returned on every row so a customer dashboard
       * that mixes new + regular songs elsewhere has one consistent field to
       * check rather than two different response shapes.
       */
      async listNew(tenantId, days = NEW_SONG_WINDOW_DAYS) {
        const { rows } = await pool_12.pool.query(`${songService_1.songService.SEARCH_SELECT}
       where s.tenant_id = $1 and s.is_archived = false and s.created_at >= now() - ($2 || ' days')::interval
       group by s.id
       order by s.created_at desc
       limit $3`, [tenantId, days, NEW_SONG_LIST_LIMIT]);
        return rows.map((r) => ({ ...songService_1.songService.toSongDTO(r), isNew: true }));
      },
      /**
       * Admin-triggered "let customers know" for a specific song (2A.5's
       * "notify customers of new additions"). Deliberately a separate, explicit
       * action rather than auto-firing on every library insert - a venue bulk
       * -importing 500 songs (see admin.routes.ts CSV import) should never spam
       * every customer 500 times; an operator picks which additions are actually
       * worth announcing.
       */
      async announce(venueId, songId, createdByUserId, segment) {
        const song = await songService_1.songService.getById(songId);
        if (!song)
          throw new errors_1.NotFoundError("Song");
        const { recipientCount } = await notificationService_1.notificationService.broadcastAnnouncement(venueId, {
          type: "NEW_SONG",
          title: "New song added!",
          body: `"${song.title}" by ${song.artist} just landed in the library - go ahead and request it.`,
          segment: segment ?? null,
          createdByUserId
        });
        return { recipientCount };
      }
    };
  }
});

