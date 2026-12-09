import type {
  AnnouncementType,
  BroadcastAnnouncementResultDTO,
  CustomerNotificationDTO,
  CustomerSegmentKey,
} from "@gomok/shared";
import { pool } from "../db/pool";
import { segmentService } from "./segmentService";
import { logger } from "../utils/logger";

const RECENT_LIMIT = 30;

type CustomerNotificationRow = {
  id: string;
  customer_id: string;
  venue_id: string;
  announcement_id: string | null;
  type: AnnouncementType;
  title: string;
  body: string;
  channel: string;
  status: string;
  created_at: Date;
  read_at: Date | null;
};

export interface BroadcastAnnouncementInput {
  type: AnnouncementType;
  title: string;
  body: string;
  /** Omitted/null = every customer with a relationship to this venue. */
  segment?: CustomerSegmentKey | null;
  createdByUserId?: string;
}

export interface NotifyCustomerInput {
  type: AnnouncementType;
  title: string;
  body: string;
}

function isMarketingAnnouncement(type: AnnouncementType): boolean {
  return type === "PROMOTION";
}

function toDTO(row: CustomerNotificationRow): CustomerNotificationDTO {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at ? row.read_at.toISOString() : null,
  };
}

export const notificationService = {
  /**
   * Fans a single announcement out to every matching customer's in-app
   * inbox. Only IN_APP is actually delivered today (a customer_notifications
   * row with channel IN_APP is immediately visible via the dashboard's
   * Updates area) - EMAIL/WHATSAPP/PUSH rows can exist in the schema and are
   * respected by a customer's own notification_prefs, but nothing sends
   * them yet (see docs/PHASE_2A_CUSTOMER_ECOSYSTEM.md "known limitations":
   * no email/WhatsApp/push gateway is wired up in this pass).
   */
  async broadcastAnnouncement(venueId: string, input: BroadcastAnnouncementInput): Promise<BroadcastAnnouncementResultDTO> {
    const announcementResult = await pool.query<{ id: string }>(
      `insert into venue_announcements (venue_id, type, title, body, segment, created_by_user_id)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [
        venueId,
        input.type,
        input.title,
        input.body,
        input.segment ? JSON.stringify({ key: input.segment }) : null,
        input.createdByUserId ?? null,
      ]
    );
    const announcementId = announcementResult.rows[0].id;

    const customerIds = input.segment
      ? await segmentService.resolveCustomerIds(venueId, input.segment)
      : await segmentService.allCustomerIdsForVenue(venueId);

    const eligible = customerIds.length
      ? (
          await pool.query<{ id: string }>(
            `select id from customers
             where id = any($1::uuid[])
               and coalesce((notification_prefs->>'inApp')::boolean, true) = true
               and ($2 = false or coalesce(marketing_consent, false) = true)`,
            [customerIds, isMarketingAnnouncement(input.type)]
          )
        ).rows.map((r) => r.id)
      : [];

    if (eligible.length > 0) {
      const values = eligible
        .map(
          (_, i) =>
            `($1, $${i + 2}, $${eligible.length + 2}, $${eligible.length + 3}, $${eligible.length + 4}, $${eligible.length + 5})`
        )
        .join(", ");
      await pool.query(
        `insert into customer_notifications (venue_id, customer_id, announcement_id, type, title, body) values ${values}`,
        [venueId, ...eligible, announcementId, input.type, input.title, input.body]
      );
    }

    logger.info("venue announcement broadcast", {
      venueId,
      announcementId,
      recipientCount: eligible.length,
      segment: input.segment ?? "ALL",
    });
    return { announcementId, recipientCount: eligible.length };
  },

  /** A single targeted notification (e.g. suggestion-available, birthday greeting) - same delivery path as a broadcast, just one recipient. */
  async notifyCustomer(venueId: string, customerId: string, input: NotifyCustomerInput): Promise<void> {
    const { rows } = await pool.query<{
      notification_prefs: { inApp?: boolean } | null;
      marketing_consent: boolean;
    }>("select notification_prefs, marketing_consent from customers where id = $1", [customerId]);
    if (rows[0] && rows[0].notification_prefs?.inApp === false) return;
    if (isMarketingAnnouncement(input.type) && !rows[0]?.marketing_consent) return;
    await pool.query(
      "insert into customer_notifications (venue_id, customer_id, type, title, body) values ($1, $2, $3, $4, $5)",
      [venueId, customerId, input.type, input.title, input.body]
    );
  },

  async listForCustomer(customerId: string, venueId: string): Promise<CustomerNotificationDTO[]> {
    const { rows } = await pool.query<CustomerNotificationRow>(
      "select * from customer_notifications where customer_id = $1 and venue_id = $2 order by created_at desc limit $3",
      [customerId, venueId, RECENT_LIMIT]
    );
    return rows.map(toDTO);
  },

  async unreadCount(customerId: string, venueId: string): Promise<number> {
    const { rows } = await pool.query<{ n: number }>(
      "select count(*)::int as n from customer_notifications where customer_id = $1 and venue_id = $2 and read_at is null",
      [customerId, venueId]
    );
    return rows[0].n;
  },

  async markRead(customerId: string, notificationId: string): Promise<void> {
    await pool.query(
      "update customer_notifications set read_at = now() where id = $1 and customer_id = $2 and read_at is null",
      [notificationId, customerId]
    );
  },

  async markAllRead(customerId: string, venueId: string): Promise<void> {
    await pool.query(
      "update customer_notifications set read_at = now() where customer_id = $1 and venue_id = $2 and read_at is null",
      [customerId, venueId]
    );
  },
};
