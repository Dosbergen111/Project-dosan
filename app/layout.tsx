import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AuthProvider } from "@/components/AuthProvider";
import { AuthModalProvider } from "@/components/auth/AuthModalProvider";
import { AppearanceProvider } from "@/components/appearance/AppearanceProvider";
import AppShell from "@/components/shell/AppShell";
import { GameProvider } from "@/components/chess/GameProvider";
import GameAuthModal from "@/components/game/GameAuthModal";
import { LanguageProvider } from "@/components/LanguageProvider";
import Script from "next/script";
import { createAppearanceBootstrapScript } from "@/lib/appearance/bootstrap";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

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
        <Script
          id="appearance-bootstrap"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: createAppearanceBootstrapScript() }}
        />
      </head>
      <body>
        <AuthProvider>
          <AppearanceProvider>
            <LanguageProvider>
              <AuthModalProvider>
                <GameProvider>
                  <AppShell>{children}</AppShell>
                  <GameAuthModal />
                </GameProvider>
              </AuthModalProvider>
            </LanguageProvider>
          </AppearanceProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
