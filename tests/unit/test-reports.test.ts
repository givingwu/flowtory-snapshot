import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseReport, readTestReport } from "../../server/adapters/test-reports.mts";

describe("structured test evidence", () => {
  it("summarizes nested JUnit suites without double counting parents", () => {
    expect(
      parseReport(
        "junit",
        '<testsuites tests="3"><testsuite name="A" tests="2" failures="1"/><testsuite name="B" tests="1" skipped="1"/></testsuites>',
      ),
    ).toEqual({ format: "junit", tests: 3, failures: 1, skipped: 1, inconclusive: false });
  });
  it("marks zero and entirely skipped tests inconclusive", () => {
    expect(parseReport("junit", '<testsuite tests="0"/>').inconclusive).toBe(true);
    expect(parseReport("junit", '<testsuite tests="2" skipped="2"/>').inconclusive).toBe(true);
  });
  it("rejects malformed or contradictory reports", () => {
    expect(() => parseReport("junit", "<testsuite>")).toThrow();
    expect(() => parseReport("junit", '<testsuite tests="1" failures="2"/>')).toThrow();
    expect(() => parseReport("json", "invalid")).toThrow();
  });
  it("does not follow report paths outside the checkout", () => {
    const root = mkdtempSync(join(tmpdir(), "flowtory-report-"));
    try {
      symlinkSync(tmpdir(), join(root, "outside"));
      writeFileSync(join(root, "valid.xml"), '<testsuite tests="1"/>');
      expect(readTestReport(root, "valid.xml", "junit").summary.tests).toBe(1);
      expect(() => readTestReport(root, "../private.xml", "junit")).toThrow();
      expect(() => readTestReport(root, "outside/private.xml", "junit")).toThrow();
      expect(() => readTestReport(root, ".env", "text")).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
