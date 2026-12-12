import type { Metadata } from "next";
import { Suspense } from "react";
import {
  Inter,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { AppShell } from "@/components/AppShell";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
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
      className={`${inter.variable} ${jetBrainsMono.variable} h-full antialiased`}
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
