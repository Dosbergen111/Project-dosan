"use client";

import PuzzlesPanel from "@/components/puzzles/PuzzlesPanel";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";

export default function PuzzlesPage() {
  const { authStatus } = useAuth();
  const ownerKey = useOwnerKey();
  return <PuzzlesPanel ownerKey={ownerKey} authStatus={authStatus} />;
}
