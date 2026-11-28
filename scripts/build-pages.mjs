import { build } from "vite";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const output = new URL("../docs/", import.meta.url);
// Leave preexisting files alone; only Vite's generated assets and public data are written.
await build({ build: { outDir: fileURLToPath(output), emptyOutDir: false } });
writeFileSync(new URL(".nojekyll", output), "\n");
