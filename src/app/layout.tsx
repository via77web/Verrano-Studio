import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "VERRANO Studio", template: "%s · VERRANO" },
  description: "AI filmmaking studio: from idea to finished video.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB" style={{ ["--font-inter" as string]: '"Inter", "Inter Variable"', ["--font-mono-face" as string]: '"JetBrains Mono", "SF Mono"' }}>
      <body>{children}</body>
    </html>
  );
}
