const { spawnSync } = require("node:child_process");
const retry = require.resolve("./next-mkdir-retry.cjs").replaceAll("\\","/");
const result = spawnSync(process.execPath, [require.resolve("next/dist/bin/next"), "build"], {
  stdio: "inherit",
  env: { ...process.env, NODE_OPTIONS: [process.env.NODE_OPTIONS, '--require="' + retry + '"'].filter(Boolean).join(" ") },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
