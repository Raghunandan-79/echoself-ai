import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EchoSelf - Academic Platform",
  description:
    "Plan your studies, develop projects, explore career paths and manage faculty reviews.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased selection:bg-emerald-500/30 selection:text-emerald-100">
        {children}
      </body>
    </html>
  );
}
