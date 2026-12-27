import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import "@/i18n";
import { DiffViewer } from "@/components/workspace/diff-viewer";

test("renders escaped diff with numbers, changes view and collapses files", async () => {
  const user = userEvent.setup();
  render(
    <DiffViewer
      text={
        "diff --git a/test.txt b/test.txt\n--- a/test.txt\n+++ b/test.txt\n@@ -1 +1,2 @@\n-old\n+<script>alert(1)</script>\n+extra\n"
      }
    />,
  );
  expect(screen.getByText("<script>alert(1)</script>")).toBeVisible();
  expect(document.querySelector("script")).toBeNull();
  expect(document.querySelectorAll('[data-diff-line="add"]')).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: "Split", exact: true }));
  expect(document.querySelector('[data-diff-mode="split"]')).toBeInTheDocument();
  expect(document.querySelectorAll('[data-diff-side="old"]')).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: /^test.txt/ }));
  expect(screen.queryByText("<script>alert(1)</script>")).not.toBeInTheDocument();
});
