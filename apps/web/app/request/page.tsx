import { Suspense } from "react";
import RequestClient from "./RequestClient";

export default function RequestPage() {
  return (
    <Suspense fallback={null}>
      <RequestClient />
    </Suspense>
  );
}
