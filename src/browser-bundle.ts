/**
 * Browser-friendly bundle entry — re-exports everything the demo needs.
 *
 * Built via:
 *   npx esbuild src/browser-bundle.ts --bundle --format=esm \
 *     --target=es2022 --platform=browser --minify \
 *     --outfile=dist-browser/efx-engine.esm.js
 */
export * from "./index.js";
export { runAllL1, L1_TESTS } from "./conformance/L1-tests.js";
export type { ConformanceResult } from "./conformance/L1-tests.js";
