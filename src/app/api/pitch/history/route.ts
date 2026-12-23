import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { z } from "zod";
import { validSession } from "@/lib/pitch";
const globals = globalThis as typeof globalThis & { studioDb?: PrismaClient };
const db = (globals.studioDb ??= new PrismaClient());
const text = z.string().max(5000);
const row = z
  .object({
    id: z.string().uuid(),
    created: z.number().int(),
    updated: z.number().int(),
    voice: text,
    source: text.optional(),
    local: z.boolean().optional(),
    question: text.optional(),
    payload: z
      .object({
        pitch: text,
        rounds: z.array(z.object({ question: text, answer: text })).max(300),
        remaining: z.number(),
        minutes: z.number(),
        finish: z.boolean(),
      })
      .refine(validSession),
    progress: z
      .array(
        z.object({
          note: text,
          done: z.boolean(),
          work: z.boolean().optional(),
          proof: z.boolean().optional(),
        }),
      )
      .max(5),
    review: z
      .object({
        keep: text,
        improve: text,
        next: text,
        actions: z.array(z.object({ task: text, evidence: text })).length(5),
      })
      .optional(),
    events: z
      .array(z.object({ time: z.number().int(), label: z.string().max(160) }))
      .max(5000),
  })
  .refine((v) => !v.review || v.progress.length === 5);
async function handle(req: Request) {
  return run(req,false);
}
async function run(req:Request,initialized:boolean) {
  const key = req.headers.get("x-studio-key");
  if (!key || !z.string().uuid().safeParse(key).success)
    return new Response(null, { status: 401 });
  const owner = createHash("sha256").update(key).digest("hex");
  try {
    if (req.method === "GET") {
      const rows = await db.studioInterview.findMany({
        where: { owner },
        orderBy: { updated: "desc" },
        include: { changes: { orderBy: { ordinal: "asc" } } },
      });
      return Response.json(
        rows.map((r) => ({
          ...(r.snapshot as object),
          events: r.changes.map((e) => ({
            time: Number(e.time),
            label: e.label,
          })),
        })),
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const body = await req.json();
    if (req.method === "DELETE") {
      await db.studioInterview.deleteMany({
        where: { owner, id: z.string().uuid().parse(body.id) },
      });
    } else {
      const { events, ...snapshot } = row.parse(body);
      const { id, updated } = snapshot;
      await db.$transaction(
        async (tx) => {
          const where = { owner_id: { owner, id } };
          const old = await tx.studioInterview.findUnique({
            where,
            select: { updated: true },
          });
          if (old && old.updated > BigInt(updated)) return;
          await tx.studioInterview.upsert({
            where,
            create: { owner, id, updated, snapshot },
            update: { updated, snapshot },
          });
          await tx.studioChange.deleteMany({ where: { owner, id } });
          if (events.length)
            await tx.studioChange.createMany({
              data: events.map((e, ordinal) => ({ ...e, ordinal, owner, id })),
            });
        },
        { isolationLevel: "Serializable" },
      );
    }
    return Response.json({ ok: true });
  } catch (e) {
    const code=e instanceof z.ZodError?"invalid":(e as {code?:string})?.code==="P2021"?"setup":"database_unavailable";
    if(code==="setup"&&!initialized&&req.method==="GET"){
      try {
        await db.$transaction([
          db.$executeRaw`-- CreateTable
CREATE TABLE IF NOT EXISTS "StudioInterview" (
    "owner" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "updated" BIGINT NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "StudioInterview_pkey" PRIMARY KEY ("owner","id")
)`,
          db.$executeRaw`-- CreateTable
CREATE TABLE IF NOT EXISTS "StudioChange" (
    "owner" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "time" BIGINT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "StudioChange_pkey" PRIMARY KEY ("owner","id","ordinal"),
    FOREIGN KEY ("owner","id") REFERENCES "StudioInterview"("owner","id") ON DELETE CASCADE ON UPDATE CASCADE
)`,
        ]);
        return run(req,true);
      } catch { /* Return setup error when schema creation isn't permitted. */ }
    }
    return Response.json(
      { ok: false,error:code },
      { status: e instanceof z.ZodError ? 400 : 503 },
    );
  }
}
export { handle as GET, handle as PUT, handle as DELETE };
