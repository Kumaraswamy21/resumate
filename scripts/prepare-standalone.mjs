import { cp, readdir, rm } from "node:fs/promises";

const output = ".next/standalone";
await cp(".next/static", `${output}/.next/static`, { recursive: true });

const projectFiles = await readdir(".");
if (projectFiles.includes("public")) {
  await cp("public", `${output}/public`, { recursive: true });
}

// Next can copy build-time environment files. Supply runtime configuration separately.
for (const name of await readdir(output)) {
  if (name === ".env" || name.startsWith(".env.")) {
    await rm(`${output}/${name}`);
  }
}
