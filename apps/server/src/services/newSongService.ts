import { NewSongDTO, CustomerSegmentKey } from "@gomok/shared";
import { pool } from "../db/pool";
import { songService, SongSearchRow } from "./songService";
import { notificationService } from "./notificationService";
import { NotFoundError } from "../errors";

const NEW_SONG_WINDOW_DAYS = 14;
const NEW_SONG_LIST_LIMIT = 60;

export const newSongService = {
  /**
   * Songs added to this venue's tenant library within the discovery window,
   * newest first - what the customer app's "New Songs" section renders
   * directly. isNew is always true here by construction (that's the whole
   * filter), but it's still returned on every row so a customer dashboard
   * that mixes new + regular songs elsewhere has one consistent field to
   * check rather than two different response shapes.
   */
  async listNew(tenantId: string, days = NEW_SONG_WINDOW_DAYS): Promise<NewSongDTO[]> {
    const { rows } = await pool.query<SongSearchRow>(
      `${songService.SEARCH_SELECT}
       where s.tenant_id = $1 and s.is_archived = false and s.created_at >= now() - ($2 || ' days')::interval
       group by s.id
       order by s.created_at desc
       limit $3`,
      [tenantId, days, NEW_SONG_LIST_LIMIT]
    );
    return rows.map((r) => ({ ...songService.toSongDTO(r), isNew: true as const }));
  },

  /**
   * Admin-triggered "let customers know" for a specific song (2A.5's
   * "notify customers of new additions"). Deliberately a separate, explicit
   * action rather than auto-firing on every library insert - a venue bulk
   * -importing 500 songs (see admin.routes.ts CSV import) should never spam
   * every customer 500 times; an operator picks which additions are actually
   * worth announcing.
   */
  async announce(
    venueId: string,
    songId: string,
    createdByUserId: string,
    segment?: string | null
  ): Promise<{ recipientCount: number }> {
    const song = await songService.getById(songId);
    if (!song) throw new NotFoundError("Song");

    const { recipientCount } = await notificationService.broadcastAnnouncement(venueId, {
      type: "NEW_SONG",
      title: "New song added!",
      body: `"${song.title}" by ${song.artist} just landed in the library - go ahead and request it.`,
      // Passed through as-is; notificationService resolves (or ignores) the key.
      segment: (segment ?? null) as CustomerSegmentKey | null,
      createdByUserId,
    });
    return { recipientCount };
  },
};
