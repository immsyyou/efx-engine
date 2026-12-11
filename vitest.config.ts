/**
 * Configuration vitest de la copie de travail « efx-2025-fidele ».
 * `cacheDir` local : node_modules est un lien symbolique vers celui du dépôt
 * principal ; on n'y écrit plus rien (cache vitest/vite gardé ici, ignoré par git).
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  cacheDir: ".vitest-cache",
  test: {
    include: ["src/**/*.test.ts", "demo/**/*.test.ts"],
  },
});
