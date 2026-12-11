import type { CustomerSegmentKey } from "@gomok/shared";

/** The 9 named CRM segments the server accepts (admin2a.routes.ts CRM_SEGMENT_KEYS). */
export const CUSTOMER_SEGMENTS: { key: CustomerSegmentKey; label: string; description: string }[] = [
  { key: "BIRTHDAYS_THIS_MONTH", label: "Birthdays this month", description: "Customers whose date of birth falls in the current month." },
  { key: "REGULAR_SINGERS", label: "Regular singers", description: "5 or more performances at this venue." },
  { key: "NEW_CUSTOMERS", label: "New customers", description: "First visit within the last 30 days." },
  { key: "INACTIVE_CUSTOMERS", label: "Inactive customers", description: "No visit in 60+ days - good win-back targets." },
  { key: "PREMIUM_MEMBERS", label: "Premium members", description: "Active membership on a tier with key PREMIUM." },
  { key: "VIP_MEMBERS", label: "VIP members", description: "Active membership on a tier with key VIP." },
  { key: "FREQUENT_INVITERS", label: "Frequent inviters", description: "Referral links used 3 or more times in total." },
  { key: "ACTIVE_THIS_WEEK", label: "Active this week", description: "Visited in the last 7 days." },
  { key: "ACTIVE_THIS_MONTH", label: "Active this month", description: "Visited in the last 30 days." },
];
