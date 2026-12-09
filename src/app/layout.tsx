import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Echoself-AI Studio | Full-Stack DGX & Cross-Modal Voice Platform",
  description:
    "Full-stack Next.js studio integrating College DGX models (Llama 3.1 8B, Qwen3-VL, GPT-OSS 20B, Qwen3.8 Flash) with Echoself-AI voice profiles and acoustic analysis.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
