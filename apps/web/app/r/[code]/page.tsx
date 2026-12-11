import { redirect } from "next/navigation";

/**
 * Referral short links. The server builds invite URLs as `/r/<code>`
 * (referralService); send them to the join page with the code attached.
 */
export default async function ReferralRedirect({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  redirect(`/account/join?ref=${encodeURIComponent(code)}`);
}
