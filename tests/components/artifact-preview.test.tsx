import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import "@/i18n";
import { ArtifactPreview, PreviewHeader } from "@/components/workspace/artifact-preview";
import type { Artifact } from "../../shared/contracts.mts";

const artifact = (name: string, kind: string) =>
  ({
    id: "artifact-test",
    relativePath: name,
    kind,
    createdAt: "2026-11-23T04:00:00Z",
    size: 100,
    digest: "a".repeat(64),
  }) as Artifact;
test("script preview shows actual language and line count without inventing execution success", () => {
  const item = artifact("verify.py", "script"),
    bytes = new TextEncoder().encode("print('one')\nprint('two')\nprint('three')\nprint('four')");
  render(
    <>
      <PreviewHeader artifact={item} bytes={bytes} onOpen={vi.fn()} />
      <ArtifactPreview artifact={item} bytes={bytes} onOpen={vi.fn()} />
    </>,
  );
  expect(screen.getByText("PY")).toBeVisible();
  expect(screen.getByText("py · 4 lines")).toBeVisible();
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByText("01")).toBeVisible();
  expect(screen.getByText("read-only source")).toBeVisible();
  expect(screen.queryByText(/exit 0/i)).toBeNull();
});
test("command preview uses recorded argv, output and exit status rather than artifact filename", () => {
  const item = artifact("opaque-record.log", "command"),
    bytes = new TextEncoder().encode(
      JSON.stringify({
        argv: ["node", "verify.mjs"],
        code: 7,
        stdout: "Actual output",
        stderr: "Actual failure",
      }),
    );
  render(
    <>
      <PreviewHeader artifact={item} bytes={bytes} onOpen={vi.fn()} stale />
      <ArtifactPreview artifact={item} bytes={bytes} />
    </>,
  );
  expect(screen.getByRole("button", { name: "node verify.mjs" })).toBeVisible();
  expect(screen.getByText("Actual output")).toHaveClass("text-destructive-foreground");
  expect(screen.getByText("Actual failure")).toBeVisible();
  expect(screen.getByText(/^Exit 7/)).toBeVisible();
  expect(screen.getByText("stale")).toBeVisible();
});

test("asset references are shown as recorded chips without invented image dimensions", () => {
  const item = artifact("reference.pdf", "asset");
  const detail = {
    verification: { evidence: [{ id: "evidence", criterionId: "AC01", artifactRefs: [item.id] }] },
  } as unknown as import("@/types").RunDetail;
  render(
    <ArtifactPreview
      artifact={item}
      bytes={new TextEncoder().encode("%PDF-fixture")}
      detail={detail}
      onOpen={vi.fn()}
    />,
  );
  expect(screen.getByText("used by AC01")).toBeVisible();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getAllByRole("button", { name: "Preview" })).toHaveLength(2);
  expect(document.querySelector("iframe,object")).toBeNull();
});
