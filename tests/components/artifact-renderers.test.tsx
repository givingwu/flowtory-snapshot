import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, test } from "vitest";
import "@/i18n";
import { ArtifactBody } from "@/components/workspace/artifact-card";
import type { Artifact } from "../../shared/contracts.mts";

function show(path: string, content: string, kind = "report") {
  const artifact = {
    id: "artifact-fixture",
    kind,
    relativePath: path,
    digest: "a".repeat(64),
    size: content.length,
  } as Artifact;
  render(
    <MemoryRouter>
      <ArtifactBody artifact={artifact} bytes={new TextEncoder().encode(content)} />
    </MemoryRouter>,
  );
}
test("Markdown renders headings, lists, fenced code, table and callout without executing HTML", () => {
  show(
    "report.md",
    "# Findings\n\n- Verified\n\n```ts\nconst ok = true;\n```\n\n| Check | Result |\n| --- | --- |\n| Unit | Pass |\n\n> Recorded evidence\n\n<script>alert(1)</script>",
  );
  expect(screen.getByRole("heading", { name: "Findings" })).toBeVisible();
  expect(screen.getByRole("table")).toHaveTextContent("Unit");
  expect(screen.getByText("const ok = true;")).toBeVisible();
  expect(document.querySelector("blockquote")).toHaveTextContent("Recorded evidence");
  expect(document.querySelector("script")).toBeNull();
});
test("script is read only numbered source and command preserves recorded output and exit code", () => {
  show("verify.sh", "echo verified\nexit 7", "script");
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByText("echo verified")).toBeVisible();
  show(
    "command.json",
    JSON.stringify({
      argv: ["node", "verify.js"],
      stdout: "actual stdout",
      stderr: "actual stderr",
      code: 7,
    }),
    "command",
  );
  expect(screen.getByText("actual stdout")).toBeVisible();
  expect(screen.getByText("actual stderr")).toBeVisible();
  expect(screen.getByText(/^Exit 7$/)).toBeVisible();
});
test("document assets offer download instead of embedding active content", () => {
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  URL.createObjectURL = () => "blob:fixture";
  URL.revokeObjectURL = () => {};
  try {
    show("report.pdf", "%PDF-fixture", "asset");
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute(
      "download",
      "report.pdf",
    );
    expect(document.querySelector("iframe,object")).toBeNull();
  } finally {
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
  }
});
