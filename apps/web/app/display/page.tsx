import { Suspense } from "react";
import DisplayClient from "./DisplayClient";

export default function DisplayPage() {
  return (
    <Suspense fallback={<main className="h-screen w-screen bg-black" />}>
      <DisplayClient />
    </Suspense>
  );
}
