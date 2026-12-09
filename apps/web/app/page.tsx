import Link from "next/link";

const LINKS = [
  { href: "/request", title: "Customer Request", desc: "What a table's QR code opens" },
  { href: "/operator", title: "Operator Station", desc: "Main control dashboard (login required)" },
  { href: "/display", title: "TV / Second Screen", desc: "Fullscreen output for the venue's TV or projector" },
  { href: "/admin", title: "Admin Panel", desc: "Song library, tables & QR codes, branding, history" },
];

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-6 text-center">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-white">GOMOK Karaoke</h1>
        <p className="mt-2 text-sm text-white/50">Local-first karaoke system - internal launcher</p>
      </div>
      <div className="grid w-full max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="rounded-2xl border border-white/10 bg-white/5 p-6 text-left transition hover:border-(--color-gold-500)/50 hover:bg-white/10"
          >
            <div className="text-lg font-medium text-white">{l.title}</div>
            <div className="mt-1 text-sm text-white/50">{l.desc}</div>
          </Link>
        ))}
      </div>
      <p className="max-w-md text-xs text-white/30">
        On the night, tables open Customer Request directly from a printed QR code. This launcher page is for
        staff/setup use on the venue PC.
      </p>
    </main>
  );
}
