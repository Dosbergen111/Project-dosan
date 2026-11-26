"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type AuthTab = "login" | "register";

type AuthModalContextValue = {
  isOpen: boolean;
  tab: AuthTab;
  open: (tab: AuthTab) => void;
  close: () => void;
  selectTab: (tab: AuthTab) => void;
  restoreFocus: () => void;
};

const AuthModalContext = createContext<AuthModalContextValue | null>(null);

export function AuthModalProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<{ isOpen: boolean; tab: AuthTab }>({
    isOpen: false,
    tab: "login",
  });
  const openerRef = useRef<HTMLElement | null>(null);

  const open = useCallback((tab: AuthTab) => {
    openerRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setModal({ isOpen: true, tab });
  }, []);

  const close = useCallback(() => {
    setModal((current) => ({ ...current, isOpen: false }));
  }, []);

  const selectTab = useCallback((tab: AuthTab) => {
    setModal((current) => ({ ...current, tab }));
  }, []);

  const restoreFocus = useCallback(() => {
    openerRef.current?.focus();
    openerRef.current = null;
  }, []);

  const value = useMemo(
    () => ({ ...modal, open, close, selectTab, restoreFocus }),
    [modal, open, close, selectTab, restoreFocus],
  );

  return <AuthModalContext.Provider value={value}>{children}</AuthModalContext.Provider>;
}

export function useAuthModal(): AuthModalContextValue {
  const context = useContext(AuthModalContext);
  if (!context) throw new Error("useAuthModal must be used within AuthModalProvider.");
  return context;
}
