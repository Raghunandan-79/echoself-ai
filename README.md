# Echoself-AI Studio (Next.js + Bun + College DGX)

Full-stack Next.js (App Router, TypeScript, Tailwind CSS) studio built with **Bun**, connecting to the College DGX OpenAI-compatible gateway (`https://ai-services.mietjmu.in/gateway/v1`) and scanning locally cached HuggingFace audio/STT models.

## Quick Start

```bash
bun install
# Copy .env.example to .env.local and add your DGX_API_KEY
bun run dev
```

Open `http://localhost:3000`.

## Scripts

- `bun run dev` — Start Next.js development server on port `3000`
- `bun run build` — Build production bundle
- `bun run start` — Start production server on port `3000`
- `bun run typecheck` — Run TypeScript typechecking (`tsc --noEmit`)
