import type {
  AdminFeedbackDTO,
  CustomerFeedbackDTO,
  FeedbackCategory,
  FeedbackStatus,
  FeedbackSummaryDTO,
  SubmitFeedbackPayload,
} from "@gomok/shared";
import { pool } from "../db/pool";
import { NotFoundError, ValidationError } from "../errors";

type CustomerFeedbackRow = {
  id: string;
  venue_id: string;
  customer_id: string | null;
  category: FeedbackCategory;
  rating: number | null;
  comment: string | null;
  is_private_complaint: boolean;
  wants_followup: boolean;
  contact_phone: string | null;
  contact_email: string | null;
  status: FeedbackStatus;
  admin_notes: string | null;
  created_at: Date;
  resolved_at: Date | null;
  resolved_by_user_id: string | null;
  customer_name?: string | null;
};

export interface FeedbackListFilters {
  status?: string;
  category?: string;
}

export interface UpdateFeedbackInput {
  status?: FeedbackStatus;
  category?: FeedbackCategory;
  adminNotes?: string;
}

function toCustomerDTO(row: CustomerFeedbackRow): CustomerFeedbackDTO {
  return {
    id: row.id,
    category: row.category,
    rating: row.rating,
    comment: row.comment,
    isPrivateComplaint: row.is_private_complaint,
    wantsFollowup: row.wants_followup,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}

function toAdminDTO(row: CustomerFeedbackRow): AdminFeedbackDTO {
  return {
    ...toCustomerDTO(row),
    customerId: row.customer_id,
    customerName: row.customer_name ?? null,
    contactPhone: row.contact_phone,
    contactEmail: row.contact_email,
    adminNotes: row.admin_notes,
    resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
  };
}

export const feedbackService = {
  /**
   * Submission is deliberately permissive: category/rating/comment are all
   * optional individually (a customer might leave just a star rating, or
   * just a comment), but at least one of rating/comment must be present -
   * an entirely empty submission carries no signal worth storing.
   */
  async submit(venueId: string, customerId: string | null, input: SubmitFeedbackPayload): Promise<CustomerFeedbackDTO> {
    if (input.rating == null && !input.comment?.trim()) {
      throw new ValidationError("A rating or a comment is required");
    }
    if (input.rating != null && (input.rating < 1 || input.rating > 5)) {
      throw new ValidationError("Rating must be between 1 and 5");
    }
    if (input.wantsFollowup && !input.contactPhone?.trim() && !input.contactEmail?.trim()) {
      throw new ValidationError("A phone number or email is required so we can follow up");
    }

    const { rows } = await pool.query<CustomerFeedbackRow>(
      `insert into customer_feedback
         (venue_id, customer_id, category, rating, comment, is_private_complaint, wants_followup, contact_phone, contact_email)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`,
      [
        venueId,
        customerId,
        input.category ?? "OVERALL",
        input.rating ?? null,
        input.comment?.trim() ?? null,
        input.isPrivateComplaint ?? false,
        input.wantsFollowup ?? false,
        input.contactPhone?.trim() ?? null,
        input.contactEmail?.trim() ?? null,
      ]
    );
    return toCustomerDTO(rows[0]);
  },

  async listMine(customerId: string, venueId: string): Promise<CustomerFeedbackDTO[]> {
    const { rows } = await pool.query<CustomerFeedbackRow>(
      "select * from customer_feedback where customer_id = $1 and venue_id = $2 order by created_at desc",
      [customerId, venueId]
    );
    return rows.map(toCustomerDTO);
  },

  /** Admin triage list - filterable by status/category, private complaints and low ratings surfaced first so an operator sees what needs attention. */
  async listForVenue(venueId: string, filters: FeedbackListFilters = {}): Promise<AdminFeedbackDTO[]> {
    const clauses = ["cf.venue_id = $1"];
    const values: unknown[] = [venueId];
    let i = 2;
    if (filters.status) {
      clauses.push(`cf.status = $${i++}`);
      values.push(filters.status);
    }
    if (filters.category) {
      clauses.push(`cf.category = $${i++}`);
      values.push(filters.category);
    }
    const { rows } = await pool.query<CustomerFeedbackRow>(
      `select cf.*, c.name as customer_name from customer_feedback cf
       left join customers c on c.id = cf.customer_id
       where ${clauses.join(" and ")}
       order by cf.is_private_complaint desc, (cf.rating is not null and cf.rating <= 2) desc, cf.created_at desc`,
      values
    );
    return rows.map(toAdminDTO);
  },

  async get(venueId: string, feedbackId: string): Promise<AdminFeedbackDTO> {
    const { rows } = await pool.query<CustomerFeedbackRow>(
      `select cf.*, c.name as customer_name from customer_feedback cf
       left join customers c on c.id = cf.customer_id
       where cf.id = $1 and cf.venue_id = $2`,
      [feedbackId, venueId]
    );
    if (!rows[0]) throw new NotFoundError("Feedback");
    return toAdminDTO(rows[0]);
  },

  /** Admin triage: recategorize, add internal notes, and/or move through the review workflow. Moving to RESOLVED/DISMISSED stamps resolvedAt + resolvedByUserId. */
  async update(
    venueId: string,
    feedbackId: string,
    resolvedByUserId: string,
    patch: UpdateFeedbackInput
  ): Promise<AdminFeedbackDTO> {
    const existing = await pool.query("select id from customer_feedback where id = $1 and venue_id = $2", [
      feedbackId,
      venueId,
    ]);
    if (!existing.rows[0]) throw new NotFoundError("Feedback");

    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    if (patch.status !== undefined) {
      fields.push(`status = $${i++}`);
      values.push(patch.status);
      if (patch.status === "RESOLVED" || patch.status === "DISMISSED") {
        fields.push(`resolved_at = now()`);
        fields.push(`resolved_by_user_id = $${i++}`);
        values.push(resolvedByUserId);
      }
    }
    if (patch.category !== undefined) {
      fields.push(`category = $${i++}`);
      values.push(patch.category);
    }
    if (patch.adminNotes !== undefined) {
      fields.push(`admin_notes = $${i++}`);
      values.push(patch.adminNotes);
    }
    if (fields.length > 0) {
      values.push(feedbackId);
      await pool.query(`update customer_feedback set ${fields.join(", ")} where id = $${i}`, values);
    }
    return this.get(venueId, feedbackId);
  },

  /** Quick counts for an admin badge/summary strip - new + private-complaint counts are what actually needs attention. */
  async summary(venueId: string): Promise<FeedbackSummaryDTO> {
    const { rows } = await pool.query<{
      new_count: number;
      private_open_count: number;
      average_rating: number | null;
    }>(
      `select
         count(*) filter (where status = 'NEW')::int as new_count,
         count(*) filter (where is_private_complaint and status not in ('RESOLVED', 'DISMISSED'))::int as private_open_count,
         avg(rating)::float as average_rating
       from customer_feedback where venue_id = $1`,
      [venueId]
    );
    return {
      newCount: rows[0].new_count,
      privateComplaintOpenCount: rows[0].private_open_count,
      averageRating: rows[0].average_rating,
    };
  },
};
