"use client";

import DailyMatch from "@/components/daily/DailyMatch";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";

function DailyRoute() {
  const { account, authStatus, setAccount } = useAuth();
  const ownerKey = useOwnerKey();
  return (
    <DailyMatch
      account={account}
      authStatus={authStatus}
      ownerKey={ownerKey}
      onProfile={(profile) => setAccount((previous) => previous ? { ...previous, ...profile } : previous)}
    />
  );
}

export default function DailyPage() {
  return <DailyRoute />;
}
