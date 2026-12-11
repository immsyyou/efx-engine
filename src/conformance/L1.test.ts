import { describe, it, expect } from "vitest";
import { runAllL1, L1_TESTS } from "./L1-tests.js";

describe("EFX engine — L1 self-checks", () => {
  it("each test is callable and returns the required shape", async () => {
    for (const t of L1_TESTS) {
      const r = await t();
      expect(typeof r.id).toBe("string");
      expect(typeof r.passed).toBe("boolean");
      expect(typeof r.details).toBe("string");
    }
  });

  it("all L1 tests pass", async () => {
    const results = await runAllL1();
    const failed = results.filter((r) => !r.passed);
    if (failed.length > 0) {
      for (const r of failed) {
        // eslint-disable-next-line no-console
        console.error(`L1 FAIL ${r.id}: ${r.details}`);
      }
    }
    expect(failed).toEqual([]);
  });

  it("CSP-T1 / CSP-T2 / CSP-T4 individually pass", async () => {
    for (const t of L1_TESTS) {
      if (!t.name.startsWith("CSP_")) continue;
      const r = await t();
      expect(r.passed, `${r.id}: ${r.details}`).toBe(true);
    }
  });

  it("SAP-T1 individually passes", async () => {
    const r = await L1_TESTS.find((t) => t.name === "SAP_T1")!();
    expect(r.passed, r.details).toBe(true);
  });

  it("EFX-T5 individually passes", async () => {
    const r = await L1_TESTS.find((t) => t.name === "EFX_T5")!();
    expect(r.passed, r.details).toBe(true);
  });

  it("DP-T3 individually passes", async () => {
    const r = await L1_TESTS.find((t) => t.name === "DP_T3")!();
    expect(r.passed, r.details).toBe(true);
  });

  it("HSL-T1 individually passes", async () => {
    const r = await L1_TESTS.find((t) => t.name === "HSL_T1")!();
    expect(r.passed, r.details).toBe(true);
  });
});
