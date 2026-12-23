-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "StudioInterview" (
    "owner" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "updated" BIGINT NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "StudioInterview_pkey" PRIMARY KEY ("owner","id")
);

-- CreateTable
CREATE TABLE "StudioChange" (
    "owner" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "time" BIGINT NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "StudioChange_pkey" PRIMARY KEY ("owner","id","ordinal")
);

-- AddForeignKey
ALTER TABLE "StudioChange" ADD CONSTRAINT "StudioChange_owner_id_fkey" FOREIGN KEY ("owner", "id") REFERENCES "StudioInterview"("owner", "id") ON DELETE CASCADE ON UPDATE CASCADE;

