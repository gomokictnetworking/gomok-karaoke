import { Suspense } from "react";
import type { Metadata } from "next";
import VoteClient from "./VoteClient";

export const metadata: Metadata = {
  title: "Live vote · GOMOK Karaoke",
};

export default function VotePage() {
  return (
    <Suspense fallback={<main className="min-h-[100dvh]" />}>
      <VoteClient />
    </Suspense>
  );
}
