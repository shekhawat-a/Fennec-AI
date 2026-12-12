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
  title: "Fennec AI — Verified Engineering Intelligence",
  description:
    "Fennec AI helps teams verify engineering skills through GitHub commit evidence, interactive skill graphs, and AI-guided interviews.",
  openGraph: {
    title: "Fennec AI — Verified Engineering Intelligence",
    description:
      "Verify engineering skills with GitHub evidence, interactive skill graphs, and AI-guided interviews.",
    siteName: "Fennec AI",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Fennec AI — Verified Engineering Intelligence",
    description:
      "Verify engineering skills with GitHub evidence, interactive skill graphs, and AI-guided interviews.",
  },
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
