var require_feedbackService = __commonJS({
  "../server/dist/services/feedbackService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.feedbackService = void 0;
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    function toCustomerDTO(row) {
      return {
        id: row.id,
        category: row.category,
        rating: row.rating,
        comment: row.comment,
        isPrivateComplaint: row.is_private_complaint,
        wantsFollowup: row.wants_followup,
        status: row.status,
        createdAt: row.created_at.toISOString()
      };
    }
    function toAdminDTO(row) {
      return {
        ...toCustomerDTO(row),
        customerId: row.customer_id,
        customerName: row.customer_name ?? null,
        contactPhone: row.contact_phone,
        contactEmail: row.contact_email,
        adminNotes: row.admin_notes,
        resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null
      };
    }
    exports2.feedbackService = {
      /**
       * Submission is deliberately permissive: category/rating/comment are all
       * optional individually (a customer might leave just a star rating, or
       * just a comment), but at least one of rating/comment must be present -
       * an entirely empty submission carries no signal worth storing.
       */
      async submit(venueId, customerId, input) {
        if (input.rating == null && !input.comment?.trim()) {
          throw new errors_1.ValidationError("A rating or a comment is required");
        }
        if (input.rating != null && (input.rating < 1 || input.rating > 5)) {
          throw new errors_1.ValidationError("Rating must be between 1 and 5");
        }
        if (input.wantsFollowup && !input.contactPhone?.trim() && !input.contactEmail?.trim()) {
          throw new errors_1.ValidationError("A phone number or email is required so we can follow up");
        }
        const { rows } = await pool_12.pool.query(`insert into customer_feedback
         (venue_id, customer_id, category, rating, comment, is_private_complaint, wants_followup, contact_phone, contact_email)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`, [
          venueId,
          customerId,
          input.category ?? "OVERALL",
          input.rating ?? null,
          input.comment?.trim() ?? null,
          input.isPrivateComplaint ?? false,
          input.wantsFollowup ?? false,
          input.contactPhone?.trim() ?? null,
          input.contactEmail?.trim() ?? null
        ]);
        return toCustomerDTO(rows[0]);
      },
      async listMine(customerId, venueId) {
        const { rows } = await pool_12.pool.query("select * from customer_feedback where customer_id = $1 and venue_id = $2 order by created_at desc", [customerId, venueId]);
        return rows.map(toCustomerDTO);
      },
      /** Admin triage list - filterable by status/category, private complaints and low ratings surfaced first so an operator sees what needs attention. */
      async listForVenue(venueId, filters = {}) {
        const clauses = ["cf.venue_id = $1"];
        const values = [venueId];
        let i = 2;
        if (filters.status) {
          clauses.push(`cf.status = $${i++}`);
          values.push(filters.status);
        }
        if (filters.category) {
          clauses.push(`cf.category = $${i++}`);
          values.push(filters.category);
        }
        const { rows } = await pool_12.pool.query(`select cf.*, c.name as customer_name from customer_feedback cf
       left join customers c on c.id = cf.customer_id
       where ${clauses.join(" and ")}
       order by cf.is_private_complaint desc, (cf.rating is not null and cf.rating <= 2) desc, cf.created_at desc`, values);
        return rows.map(toAdminDTO);
      },
      async get(venueId, feedbackId) {
        const { rows } = await pool_12.pool.query(`select cf.*, c.name as customer_name from customer_feedback cf
       left join customers c on c.id = cf.customer_id
       where cf.id = $1 and cf.venue_id = $2`, [feedbackId, venueId]);
        if (!rows[0])
          throw new errors_1.NotFoundError("Feedback");
        return toAdminDTO(rows[0]);
      },
      /** Admin triage: recategorize, add internal notes, and/or move through the review workflow. Moving to RESOLVED/DISMISSED stamps resolvedAt + resolvedByUserId. */
      async update(venueId, feedbackId, resolvedByUserId, patch) {
        const existing = await pool_12.pool.query("select id from customer_feedback where id = $1 and venue_id = $2", [feedbackId, venueId]);
        if (!existing.rows[0])
          throw new errors_1.NotFoundError("Feedback");
        const fields = [];
        const values = [];
        let i = 1;
        if (patch.status !== void 0) {
          fields.push(`status = $${i++}`);
          values.push(patch.status);
          if (patch.status === "RESOLVED" || patch.status === "DISMISSED") {
            fields.push(`resolved_at = now()`);
            fields.push(`resolved_by_user_id = $${i++}`);
            values.push(resolvedByUserId);
          }
        }
        if (patch.category !== void 0) {
          fields.push(`category = $${i++}`);
          values.push(patch.category);
        }
        if (patch.adminNotes !== void 0) {
          fields.push(`admin_notes = $${i++}`);
          values.push(patch.adminNotes);
        }
        if (fields.length > 0) {
          values.push(feedbackId);
          await pool_12.pool.query(`update customer_feedback set ${fields.join(", ")} where id = $${i}`, values);
        }
        return this.get(venueId, feedbackId);
      },
      /** Quick counts for an admin badge/summary strip - new + private-complaint counts are what actually needs attention. */
      async summary(venueId) {
        const { rows } = await pool_12.pool.query(`select
         count(*) filter (where status = 'NEW')::int as new_count,
         count(*) filter (where is_private_complaint and status not in ('RESOLVED', 'DISMISSED'))::int as private_open_count,
         avg(rating)::float as average_rating
       from customer_feedback where venue_id = $1`, [venueId]);
        return {
          newCount: rows[0].new_count,
          privateComplaintOpenCount: rows[0].private_open_count,
          averageRating: rows[0].average_rating
        };
      }
    };
  }
});

