"use client";

import PuzzlesPanel from "@/components/puzzles/PuzzlesPanel";
import { useAuth } from "@/components/AuthProvider";

export default function PuzzlesPage() {
  const { account, isSessionLoading } = useAuth();
  return <PuzzlesPanel userId={account?.id ?? null} isSessionLoading={isSessionLoading} />;
}
