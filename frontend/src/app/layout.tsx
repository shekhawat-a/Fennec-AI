import type { Metadata } from "next";
import { Suspense } from "react";
import {
  Inter,
  JetBrains_Mono,
  Newsreader,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/AppShell";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-editorial",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SkillProof AI — Enterprise Skills & Proof Intelligence",
  description:
    "Hire and verify for real skills, not just resumes. GitHub commit proof verification, interactive 3D skill graphs, camera-proctored AI voice interviews, and curriculum gap intelligence.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${inter.variable} ${jetBrainsMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-canvas text-primary font-sans selection:bg-brand-orange/20 selection:text-primary">
        <ThemeProvider
          forcedTheme="light"
          defaultTheme="light"
          enableSystem={false}
          storageKey="skillproof-theme-v2"
        >
          <AuthProvider>
            <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
              <AppShell>{children}</AppShell>
            </Suspense>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
