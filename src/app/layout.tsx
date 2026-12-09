import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EchoSelf Studio — Private AI Voice Cloning & Audio Creator",
  description:
    "Clone voices privately on your laptop, generate natural speech, and craft studio-grade voiceovers.",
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
