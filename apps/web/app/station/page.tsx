import { Suspense } from "react";
import StationClient from "./StationClient";

export const metadata = { title: "Request Station - GOMOK Karaoke" };

export default function StationPage() {
  return (
    <Suspense fallback={null}>
      <StationClient />
    </Suspense>
  );
}
