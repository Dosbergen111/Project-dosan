import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AuthProvider } from "@/components/AuthProvider";
import { AuthModalProvider } from "@/components/auth/AuthModalProvider";
import AppShell from "@/components/shell/AppShell";
import { GameProvider } from "@/components/chess/GameProvider";
import GameAuthModal from "@/components/game/GameAuthModal";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const themeInitializationScript = `
try {
  const savedTheme = localStorage.getItem("chess.theme.v1");
  const theme = savedTheme === "light" || savedTheme === "dark"
    ? savedTheme
    : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
} catch {
  document.documentElement.dataset.theme =
    matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
`;

export const metadata: Metadata = {
  title: "ChessMaster",
  description: "Играйте в шахматы и развивайте свой рейтинг.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ru"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitializationScript }} />
      </head>
      <body>
        <AuthProvider>
          <AuthModalProvider>
            <GameProvider>
              <AppShell>{children}</AppShell>
              <GameAuthModal />
            </GameProvider>
          </AuthModalProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
