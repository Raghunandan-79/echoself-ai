import { NextResponse } from "next/server";
import { listProfiles, listRuns } from "@/lib/db";
import { listDgxModels, probeDgxModel } from "@/lib/dgx";
import { scanLocalHfCache } from "@/lib/local-cache";

export async function GET() {
  const dgxList = await listDgxModels();
  const probed = dgxList.models.length
    ? await Promise.all(dgxList.models.map((m) => probeDgxModel(m.id, 10000)))
    : [];
  const local = scanLocalHfCache();
  const profiles = listProfiles();
  const runs = listRuns();

  const report = {
    generatedAt: new Date().toISOString(),
    dgxGateway: dgxList.baseUrl,
    dgxModels: probed,
    localCachedModels: local.models.filter((m) => m.cached),
    stats: {
      profilesCount: profiles.length,
      runsCount: runs.length,
    },
  };

  return NextResponse.json(report);
}
