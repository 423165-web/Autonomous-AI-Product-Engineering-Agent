import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const targetBase = path.join(rootDir, specifier.slice(2));
      const candidates = [`${targetBase}.ts`, `${targetBase}.tsx`, path.join(targetBase, "index.ts")];
      const match = candidates.find((candidate) => existsSync(candidate));
      if (match) {
        return nextResolve(pathToFileURL(match).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
