import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "VERRANO Studio", template: "%s · VERRANO" },
  description: "AI filmmaking studio: from idea to finished video.",
  applicationName: "VERRANO",
  appleWebApp: { capable: true, title: "VERRANO", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0b0c0e" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" style={{ ["--font-inter" as string]: '"Inter", "Inter Variable"', ["--font-mono-face" as string]: '"JetBrains Mono", "SF Mono"' }}>
      <body>{children}</body>
    </html>
  );
}
