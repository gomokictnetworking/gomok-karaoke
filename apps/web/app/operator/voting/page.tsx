"use client";

import StaffGate from "@/components/operator/StaffGate";
import VotingConsole from "@/components/voting/VotingConsole";

export default function OperatorVotingPage() {
  return <StaffGate>{(user) => <VotingConsole user={user} />}</StaffGate>;
}
