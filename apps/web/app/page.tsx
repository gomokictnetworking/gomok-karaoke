import Link from "next/link";
import LauncherVenueLink from "@/components/customer/LauncherVenueLink";

const CUSTOMER_LINKS = [
  { href: "/request", title: "Customer Request", desc: "What a table's QR code opens" },
  { href: "/account", title: "Customer Account", desc: "Sign-in, history, favorites, rewards, invites" },
  { href: "/station", title: "Request Station", desc: "Touch kiosk for a venue's request station" },
];

const STAFF_LINKS = [
  { href: "/operator", title: "Operator Station", desc: "Main control dashboard (login required)" },
  { href: "/display", title: "TV / Second Screen", desc: "Fullscreen output for the venue's TV or projector" },
  { href: "/admin", title: "Admin Panel", desc: "Song library, tables & QR codes, branding, history" },
];

const CARD =
  "block rounded-2xl border border-white/10 bg-white/5 p-6 text-left transition duration-150 hover:border-(--color-gold-500)/50 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-gold-500)/70";

function Card({ title, desc }: { title: string; desc: string }) {
  return (
    <>
      <div className="text-lg font-medium text-white">{title}</div>
      <div className="mt-1 text-sm text-white/50">{desc}</div>
    </>
  );
}

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-6 py-12 text-center">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-white">GOMOK Karaoke</h1>
        <p className="mt-2 text-sm text-white/50">Local-first karaoke system - internal launcher</p>
      </div>
      <section className="w-full max-w-2xl" aria-labelledby="launcher-customers">
        <h2 id="launcher-customers" className="mb-3 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">
          For customers
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {CUSTOMER_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={CARD}>
              <Card title={l.title} desc={l.desc} />
            </Link>
          ))}
          <LauncherVenueLink className={CARD}>
            <Card title="Public Venue Page" desc="Shareable page: events, menu, new songs, live queue" />
          </LauncherVenueLink>
        </div>
      </section>
      <section className="w-full max-w-2xl" aria-labelledby="launcher-staff">
        <h2 id="launcher-staff" className="mb-3 text-left text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">
          For staff
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {STAFF_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={CARD}>
              <Card title={l.title} desc={l.desc} />
            </Link>
          ))}
        </div>
      </section>
      <p className="max-w-md text-xs text-white/30">
        On the night, tables open Customer Request directly from a printed QR code. This launcher page is for
        staff/setup use on the venue PC.
      </p>
    </main>
  );
}
