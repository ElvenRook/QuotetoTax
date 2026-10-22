import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/Providers";
import { CookieBanner } from "@/components/layout/CookieBanner";
import { RegisterSW } from "@/components/pwa/RegisterSW";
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
  title: {
    default: "QuotetoTax — UK quotations in under a minute",
    template: "%s | QuotetoTax",
  },
  description:
    "Create accurate, professional UK quotations for local service businesses in under a minute.",
  // Tab/home-screen icons come from the baked-in file conventions:
  // src/app/favicon.ico + src/app/apple-icon.png (the QT brand mark).
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1d4ed8",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading headers() marks this layout dynamic, which Next requires in order
  // to attach the per-request CSP nonce (set on the x-nonce request header by
  // the proxy) to its inline bootstrap/RSC scripts.
  await headers();
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
        suppressHydrationWarning
      >
        <Providers>
          {children}
          <CookieBanner />
          <RegisterSW />
        </Providers>
      </body>
    </html>
  );
}
