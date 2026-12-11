"use client";

import OperatorDashboard from "@/components/OperatorDashboard";
import StaffGate from "@/components/operator/StaffGate";

export default function OperatorPage() {
  return <StaffGate>{(user, signOut) => <OperatorDashboard user={user} onSignOut={signOut} />}</StaffGate>;
}
