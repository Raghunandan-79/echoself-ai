import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EchoSelf · Pitch Studio",
  description:
    "Rehearse your project pitch aloud, take questions and get feedback from a voice coach.",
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

