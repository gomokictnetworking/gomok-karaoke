import type { Metadata } from "next";
import VenuePageClient from "./VenuePageClient";

/**
 * Server-side API base for metadata only (the page body fetches from the
 * browser, which resolves the API host from the address it was opened on).
 */
function serverApiBase(): string {
  return (process.env.NEXT_PUBLIC_API_URL || process.env.API_URL || "http://localhost:4000").replace(/\/$/, "");
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const res = await fetch(`${serverApiBase()}/api/public2a/venues/${encodeURIComponent(slug)}`, { cache: "no-store" });
    if (!res.ok) return { title: "Venue - GOMOK Karaoke" };
    const v = (await res.json()) as { name: string; tagline: string | null; seoDescription: string | null; logoUrl: string | null };
    const description = v.seoDescription || v.tagline || `Karaoke at ${v.name}: songs, events and the menu.`;
    return {
      title: `${v.name} - Karaoke`,
      description,
      openGraph: { title: v.name, description, ...(v.logoUrl ? { images: [v.logoUrl] } : {}) },
    };
  } catch {
    return { title: "Venue - GOMOK Karaoke" };
  }
}

export default async function VenuePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <VenuePageClient slug={slug} />;
}
