"use client";

import type { ComponentType, ReactNode } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LiaArrowLeftSolid,
  LiaBarsSolid,
  LiaAngleDownSolid,
  LiaBookOpenSolid,
  LiaCalendarSolid,
  LiaChessBoardSolid,
  LiaChessSolid,
  LiaComments,
  LiaCogSolid,
  LiaCrownSolid,
  LiaGlobeSolid,
  LiaHistorySolid,
  LiaIdCardSolid,
  LiaInfoSolid,
  LiaMoon,
  LiaPuzzlePieceSolid,
  LiaSearchSolid,
  LiaSignOutAltSolid,
  LiaSun,
  LiaTrophySolid,
  LiaUserSolid,
} from "react-icons/lia";
import { useAuth, useOwnerKey } from "@/components/AuthProvider";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useGame } from "@/components/chess/GameProvider";
import AnimatedBackground from "@/components/appearance/AnimatedBackground";
import { loadState, saveNow, scopedStorageKey } from "@/lib/storage";
import { useLanguage } from "@/components/LanguageProvider";
import LanguageSwitcher from "@/components/i18n/LanguageSwitcher";

type MenuIcon = ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
type RouteLink = { href: string; label: string; icon: MenuIcon };
type RouteGroup = { label: string; links: RouteLink[]; adminOnly?: boolean };

const routeGroups: RouteGroup[] = [
  {
    label: "Игра и режимы",
    links: [
      { href: "/play", label: "Игра", icon: LiaChessBoardSolid },
      { href: "/daily", label: "Дневной матч", icon: LiaCalendarSolid },
      { href: "/online", label: "Онлайн", icon: LiaGlobeSolid },
      { href: "/analysis", label: "Анализ", icon: LiaSearchSolid },
    ],
  },
  {
    label: "Обучение и практика",
    links: [
      { href: "/puzzles", label: "Задачи", icon: LiaPuzzlePieceSolid },
      { href: "/openings", label: "Дебюты", icon: LiaChessSolid },
      { href: "/rules", label: "Правила", icon: LiaBookOpenSolid },
    ],
  },
  {
    label: "Сообщество и статистика",
    links: [
      { href: "/profile", label: "Профиль", icon: LiaIdCardSolid },
      { href: "/history", label: "История", icon: LiaHistorySolid },
      { href: "/leaderboard", label: "Лидеры", icon: LiaTrophySolid },
      { href: "/chat", label: "Чат", icon: LiaComments },
    ],
  },
  {
    label: "Система",
    links: [
      { href: "/settings", label: "Настройки", icon: LiaCogSolid },
      { href: "/support", label: "Помощь и техподдержка", icon: LiaInfoSolid },
      { href: "/pay", label: "Premium", icon: LiaCrownSolid },
      { href: "/about", label: "О программе", icon: LiaInfoSolid },
    ],
  },
  {
    label: "Администрирование",
    adminOnly: true,
    links: [
      { href: "/admin", label: "Пользователи", icon: LiaUserSolid },
      { href: "/admin/puzzles", label: "Задачи админа", icon: LiaPuzzlePieceSolid },
    ],
  },
];

function normalizePath(path: string) {
  if (path === "/analyze") return "/analysis";
  if (path === "/leaders") return "/leaderboard";
  return path;
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = normalizePath(usePathname() ?? "/play");
  const router = useRouter();
  const { account, authStatus, clearAccount } = useAuth();
  const ownerKey = useOwnerKey();
  const { open: openAuthModal } = useAuthModal();
  const game = useGame();
  const { t } = useLanguage();
  const [mobileMenuState, setMobileMenuState] = useState({
    pathname: "",
    open: false,
  });
  const mobileMenuOpen =
    mobileMenuState.pathname === pathname && mobileMenuState.open;
  const [dropdownTop, setDropdownTop] = useState<number>();
  const setMobileMenuOpen = (
    nextOpen: boolean | ((currentOpen: boolean) => boolean),
  ) => {
    setMobileMenuState((current) => {
      const currentOpen =
        current.pathname === pathname && current.open;
      return {
        pathname,
        open:
          typeof nextOpen === "function"
            ? nextOpen(currentOpen)
            : nextOpen,
      };
    });
  };
  const [menuOwnerKey, setMenuOwnerKey] = useState("");
  const menuStorageKey = scopedStorageKey("chess.sidebar.v1", ownerKey);
  const menuReady = authStatus !== "loading" && menuOwnerKey === ownerKey;
  const isAdmin = account?.role === "admin" || account?.role === "moderator";
  const visibleGroups = routeGroups.filter((group) => !group.adminOnly || isAdmin);
  const allVisibleLinks = visibleGroups.flatMap((group) => group.links);
  const currentGroup = visibleGroups.find((group) =>
    group.links.some((link) => link.href === pathname),
  );
  const currentLink = allVisibleLinks.find((link) => link.href === pathname);
  const isPlayPage = pathname === "/play";
  const pageTitle =
    currentLink?.label ?? (pathname === "/checkout" ? "Оплата" : "Раздел");
  const sectionGroup =
    currentGroup ?? visibleGroups.find((group) => group.label === "Система");

  useEffect(() => {
    if (authStatus === "loading") return;
    const saved = loadState(
      menuStorageKey,
      false,
      (value): value is boolean => typeof value === "boolean",
    );
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setMobileMenuState({
        pathname: normalizePath(window.location.pathname),
        open: saved,
      });
      setMenuOwnerKey(ownerKey);
    });
    return () => {
      active = false;
    };
  }, [authStatus, menuStorageKey, ownerKey]);

  useEffect(() => {
    if (menuReady) saveNow(menuStorageKey, mobileMenuOpen);
  }, [menuReady, menuStorageKey, mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuState((current) => ({ ...current, open: false }));
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function closeOutside(event: MouseEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest(".sections-menu-toggle, .sections-dropdown")
      ) {
        setMobileMenuState((current) => ({ ...current, open: false }));
      }
    }
    document.addEventListener("click", closeOutside);
    return () => document.removeEventListener("click", closeOutside);
  }, [mobileMenuOpen]);

  async function logout() {
    await fetch("/api/logout", { method: "POST" }).catch(() => undefined);
    clearAccount();
  }

  function goBack() {
    if (
      window.history.length > 1 &&
      document.referrer.startsWith(window.location.origin)
    ) {
      router.back();
      return;
    }
    router.push("/play");
  }

  function renderRouteLink({ href, label, icon: Icon }: RouteLink) {
    const active = pathname === href;
    return (
      <Link
        key={href}
        href={href}
        className={`route-link${active ? " active" : ""}`}
        aria-current={active ? "page" : undefined}
        onClick={() => setMobileMenuOpen(false)}
      >
        <Icon size={18} aria-hidden={true} />
        <span>{t(label)}</span>
      </Link>
    );
  }

  return (
    <>
      <AnimatedBackground />
      <div
        className={`app-shell ${isPlayPage ? "app-shell-play" : "app-shell-section"}`}
      >
        <div className="app-shell-header">
          <header className="site-header">
            <h1>
              <Link href="/play">Chess Master</Link>
            </h1>
            <nav className="header-right" aria-label={t("Основная навигация")}>
              <Link className="auth-button" href="/pay">
                <LiaCrownSolid aria-hidden="true" />
                <span>{t("Premium")}</span>
              </Link>
              <LanguageSwitcher />
              {authStatus === "loading" ? (
                <span
                  className="session-skeleton"
                  aria-label="Загрузка профиля"
                  aria-busy="true"
                />
              ) : account ? (
                <>
                  <Link className="header-profile" href="/profile">
                    <LiaUserSolid aria-hidden="true" />
                    <span>
                      {account.username} · {account.league} · {account.elo}{" "}
                      Elo · {t("Энергия")}: {account.is_premium ? "∞" : account.energy}
                    </span>
                  </Link>
                  <button
                    className="logout-button"
                    type="button"
                    onClick={logout}
                    aria-label={t("Выйти")}
                  >
                    <LiaSignOutAltSolid aria-hidden="true" />
                    <span>{t("Выйти")}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="auth-button"
                  onClick={() => openAuthModal("login")}
                >
                  <LiaUserSolid aria-hidden="true" />
                  <span>{t("Войти / Регистрация")}</span>
                </button>
              )}
              {isPlayPage && (
                <button
                  type="button"
                  className="sections-menu-toggle"
                  aria-label={t("Разделы")}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="sections-dropdown"
                  onClick={() => {
                    if (!mobileMenuOpen && window.matchMedia("(max-width: 600px)").matches) {
                      const header = document.querySelector(".site-header");
                      setDropdownTop(
                        header
                          ? Math.ceil(header.getBoundingClientRect().bottom + 8)
                          : 8,
                      );
                    } else {
                      setDropdownTop(undefined);
                    }
                    setMobileMenuOpen((open) => !open);
                  }}
                >
                  <LiaBarsSolid aria-hidden="true" />
                  <span>{t("Разделы")}</span>
                  <LiaAngleDownSolid aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="auth-button theme-toggle"
                aria-label={t("Переключить тему")}
                aria-pressed={game.lightTheme}
                onClick={() => game.setLightTheme(!game.lightTheme)}
              >
                {game.lightTheme ? (
                  <LiaMoon aria-hidden="true" />
                ) : (
                  <LiaSun aria-hidden="true" />
                )}
              </button>
            </nav>
          </header>

          {isPlayPage && mobileMenuOpen && (
            <nav
              id="sections-dropdown"
              className="sections-dropdown"
              aria-label={t("Все разделы")}
              style={{ top: dropdownTop }}
            >
              {visibleGroups.map((group) => (
                <section key={group.label} className="mobile-route-group">
                  <h2>{t(group.label)}</h2>
                  {group.links.map(renderRouteLink)}
                </section>
              ))}
            </nav>
          )}
        </div>

        <div
          className={
            isPlayPage ? "play-page-container" : "section-page-container"
          }
        >
          {isPlayPage ? (
            null
          ) : (
            <div className="section-navigation">
              <div className="section-heading-row">
                <button className="back-button" type="button" onClick={goBack}>
                  <LiaArrowLeftSolid aria-hidden="true" />
                  <span>{t("Назад")}</span>
                </button>
                <h2>{t(pageTitle)}</h2>
              </div>
              {sectionGroup && (
                <nav
                  className="section-tab-list"
                  aria-label={t(sectionGroup.label)}
                >
                  {sectionGroup.links.map(renderRouteLink)}
                </nav>
              )}
            </div>
          )}
          <main className="route-content">{children}</main>
        </div>
      </div>
    </>
  );
}
