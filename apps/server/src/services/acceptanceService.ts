import type { AcceptanceMode, ApprovalStatus, PendingApprovalDTO, RequestAcceptanceRulesDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { ConflictError, NotFoundError } from "../errors";

const DEFAULT_RULES: RequestAcceptanceRulesDTO = {
  mode: "AUTOMATIC",
  memberAutoApprove: true,
  guestRequiresApproval: false,
  restrictedSongIds: [],
  tablesRequiringApproval: [],
  customerVersionChoiceEnabled: true,
};

type RequestAcceptanceRulesRow = {
  venue_id: string;
  mode: AcceptanceMode;
  member_auto_approve: boolean;
  guest_requires_approval: boolean;
  restricted_song_ids: string[] | null;
  tables_requiring_approval: string[] | null;
  customer_version_choice_enabled: boolean | null;
  updated_at: Date;
};

export type PendingApprovalRow = {
  id: string;
  venue_id: string;
  song_request_id: string;
  song_id: string;
  singer_name: string;
  table_id: string | null;
  customer_id: string | null;
  status: ApprovalStatus;
  decided_by_user_id: string | null;
  decided_at: Date | null;
  reason: string | null;
  created_at: Date;
};

type PendingApprovalListRow = PendingApprovalRow & {
  song_title: string;
  song_artist: string;
  table_label: string | null;
  sr_request_type: PendingApprovalDTO["requestType"] | null;
  sr_participant_names: string[] | null;
  sr_private_note: string | null;
  sr_station_name: string | null;
};

/** A pending_approvals row plus the originating request's Request Station preferences. */
export type PendingApprovalWithPreferencesRow = PendingApprovalRow & {
  sr_version_id: string | null;
  sr_key_offset_semitones: number | null;
  sr_tempo_percent: number | null;
};

export interface AutoApproveInput {
  songId: string;
  tableCode: string | null;
  hasActiveMembership: boolean;
}

function toDTO(row: RequestAcceptanceRulesRow): RequestAcceptanceRulesDTO {
  return {
    mode: row.mode,
    memberAutoApprove: row.member_auto_approve,
    guestRequiresApproval: row.guest_requires_approval,
    restrictedSongIds: row.restricted_song_ids ?? [],
    tablesRequiringApproval: row.tables_requiring_approval ?? [],
    customerVersionChoiceEnabled: row.customer_version_choice_enabled ?? true,
  };
}

export const acceptanceService = {
  /**
   * No configured row = AUTOMATIC with every rule off - this is exactly
   * Phase 1's only behavior, so every venue that never visits the new
   * admin settings panel keeps working identically to before this phase.
   */
  async getRules(venueId: string): Promise<RequestAcceptanceRulesDTO> {
    const { rows } = await pool.query<RequestAcceptanceRulesRow>(
      "select * from request_acceptance_rules where venue_id = $1",
      [venueId]
    );
    return rows[0] ? toDTO(rows[0]) : DEFAULT_RULES;
  },

  async upsertRules(venueId: string, patch: Partial<RequestAcceptanceRulesDTO>): Promise<RequestAcceptanceRulesDTO> {
    const current = await this.getRules(venueId);
    const merged = { ...current, ...patch };
    const { rows } = await pool.query<RequestAcceptanceRulesRow>(
      `insert into request_acceptance_rules
         (venue_id, mode, member_auto_approve, guest_requires_approval, restricted_song_ids, tables_requiring_approval, customer_version_choice_enabled, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, now())
       on conflict (venue_id) do update set
         mode = excluded.mode, member_auto_approve = excluded.member_auto_approve, guest_requires_approval = excluded.guest_requires_approval,
         restricted_song_ids = excluded.restricted_song_ids, tables_requiring_approval = excluded.tables_requiring_approval,
         customer_version_choice_enabled = excluded.customer_version_choice_enabled, updated_at = now()
       returning *`,
      [
        venueId,
        merged.mode,
        merged.memberAutoApprove,
        merged.guestRequiresApproval,
        merged.restrictedSongIds,
        merged.tablesRequiringApproval,
        merged.customerVersionChoiceEnabled,
      ]
    );
    return toDTO(rows[0]);
  },

  /**
   * The single decision point every incoming request passes through.
   * Returns true when the request should skip straight into the queue
   * (today's only behavior); false means it must wait in
   * pending_approvals for an operator decision. Operator override always
   * exists on top of this via approve()/reject() below - this function
   * only decides the *default* path a request takes.
   */
  async shouldAutoApprove(venueId: string, input: AutoApproveInput): Promise<boolean> {
    const rules = await this.getRules(venueId);
    if (rules.mode === "AUTOMATIC") return true;
    if (rules.mode === "MANUAL") return false;
    if (rules.restrictedSongIds.includes(input.songId)) return false;
    if (input.tableCode && rules.tablesRequiringApproval.includes(input.tableCode)) return false;
    if (input.hasActiveMembership && rules.memberAutoApprove) return true;
    if (!input.hasActiveMembership && rules.guestRequiresApproval) return false;
    return true;
  },

  async listPending(venueId: string): Promise<PendingApprovalDTO[]> {
    const { rows } = await pool.query<PendingApprovalListRow>(
      `select pa.*, s.title as song_title, s.artist as song_artist, t.label as table_label,
              sr.request_type as sr_request_type, sr.participant_names as sr_participant_names,
              sr.private_note as sr_private_note, sr.station_name as sr_station_name
       from pending_approvals pa
       join songs s on s.id = pa.song_id
       left join tables t on t.id = pa.table_id
       left join song_requests sr on sr.id = pa.song_request_id
       where pa.venue_id = $1 and pa.status = 'AWAITING_APPROVAL'
       order by pa.created_at asc`,
      [venueId]
    );
    return rows.map((r) => ({
      id: r.id,
      songId: r.song_id,
      songTitle: r.song_title,
      songArtist: r.song_artist,
      singerName: r.singer_name,
      tableLabel: r.table_label,
      customerId: r.customer_id,
      status: r.status,
      createdAt: r.created_at.toISOString(),
      requestType: r.sr_request_type ?? "SOLO",
      participantNames: r.sr_participant_names ?? [],
      privateNote: r.sr_private_note,
      stationName: r.sr_station_name,
    }));
  },

  /**
   * Also pulls the originating song_requests row's version_id/key_offset_semitones/
   * tempo_percent (Request Station preferences) alongside the pending_approvals
   * row, so approveFromPending can seed the queue entry from them the same way
   * the direct-to-queue path does - a request that had to wait for operator
   * approval must not lose the customer's stated version/key/tempo preference.
   */
  async getById(venueId: string, approvalId: string): Promise<PendingApprovalWithPreferencesRow> {
    const { rows } = await pool.query<PendingApprovalWithPreferencesRow>(
      `select pa.*, sr.version_id as sr_version_id, sr.key_offset_semitones as sr_key_offset_semitones,
              sr.tempo_percent as sr_tempo_percent
       from pending_approvals pa
       left join song_requests sr on sr.id = pa.song_request_id
       where pa.id = $1 and pa.venue_id = $2`,
      [approvalId, venueId]
    );
    if (!rows[0]) throw new NotFoundError("Pending approval");
    if (rows[0].status !== "AWAITING_APPROVAL") throw new ConflictError("This request has already been decided");
    return rows[0];
  },

  async reject(venueId: string, approvalId: string, decidedByUserId: string, reason?: string): Promise<void> {
    const approval = await this.getById(venueId, approvalId);
    await pool.query(
      "update pending_approvals set status = 'REJECTED', decided_by_user_id = $1, decided_at = now(), reason = $2 where id = $3",
      [decidedByUserId, reason ?? null, approval.id]
    );
  },
};
