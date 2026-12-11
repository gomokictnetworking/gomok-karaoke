import { Suspense } from "react";
import AccountHome from "./AccountHome";

export const metadata = { title: "My account - GOMOK Karaoke" };

export default function AccountPage() {
  return (
    <Suspense fallback={null}>
      <AccountHome />
    </Suspense>
  );
}
