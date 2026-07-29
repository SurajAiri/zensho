import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl = "https://zensho.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Zensho — The AI rough-cut editor that stays on your machine",
    template: "%s — Zensho",
  },
  description:
    "Zensho is a desktop video editor that transcribes your footage, cuts the rambling and dead air with AI, and hands you a clean OTIO timeline for DaVinci Resolve or Premiere. Your video files never leave your drive.",
  keywords: [
    "AI video editor",
    "rough cut editor",
    "desktop video editor",
    "OpenTimelineIO",
    "OTIO export",
    "DaVinci Resolve",
    "Premiere Pro",
    "transcript editing",
    "Deepgram",
    "privacy-first video editing",
  ],
  authors: [{ name: "Zensho" }],
  openGraph: {
    title: "Zensho — The AI rough-cut editor that stays on your machine",
    description:
      "Transcribe, cut, and review your rough cut with AI — then export a real timeline to DaVinci Resolve or Premiere. A native desktop app. Your video files never leave your drive.",
    url: siteUrl,
    siteName: "Zensho",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Zensho — The AI rough-cut editor that stays on your machine",
    description:
      "Transcribe, cut, and review your rough cut with AI — then export a real timeline to DaVinci Resolve or Premiere. Your video files never leave your drive.",
  },
  icons: {
    icon: "/icon.png",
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
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
