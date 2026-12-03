"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { fetchCurrentSession } from "@/lib/session";

export type Account = {
  id: number;
  username: string;
  elo: number;
  energy: number;
  role: string;
  is_premium: boolean;
  league: string;
};

type AuthContextValue = {
  account: Account | null;
  authStatus: "loading" | "guest" | "user";
  isSessionLoading: boolean;
  setAccount: Dispatch<SetStateAction<Account | null>>;
  clearAccount: () => void;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);

  useEffect(() => {
    document.body.classList.toggle("premium-theme", account?.is_premium === true);
  }, [account?.is_premium]);

  const refreshProfile = useCallback(async () => {
    const profile = await fetchCurrentSession();
    setAccount(profile);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchCurrentSession(controller.signal)
      .then((profile) => setAccount(profile))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          console.error("Could not load the profile:", error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsSessionLoading(false);
      });

    return () => controller.abort();
  }, []);

  const clearAccount = useCallback(() => setAccount(null), []);
  const value = useMemo(
    (): AuthContextValue => ({
      account,
      authStatus: isSessionLoading ? "loading" : account ? "user" : "guest",
      isSessionLoading,
      setAccount,
      clearAccount,
      refreshProfile,
    }),
    [account, isSessionLoading, clearAccount, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useOwnerKey(): "guest" | `u${number}` {
  const { account } = useAuth();
  return account ? `u${account.id}` : "guest";
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}
