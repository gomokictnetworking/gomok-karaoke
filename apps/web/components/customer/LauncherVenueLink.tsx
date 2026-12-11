"use client";

import Link from "next/link";
import { useVenue } from "@/lib/useVenue";

/** The public venue page needs the venue's slug, which only the API knows. */
export default function LauncherVenueLink({ className, children }: { className: string; children: React.ReactNode }) {
  const { venue } = useVenue();
  if (!venue) return <div className={`${className} pointer-events-none opacity-50`}>{children}</div>;
  return (
    <Link href={`/v/${venue.slug}`} className={className}>
      {children}
    </Link>
  );
}
