// Guard catalog parity and interpolation contracts so untranslated UI copy cannot silently fall back.
import assert from "node:assert/strict";
import { createInstance } from "i18next";
import { test } from "vitest";
import { en, zh } from "@/i18n/resources.ts";

function leaves(value: Record<string, unknown>, prefix = ""): Record<string, string> {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, v]) =>
      typeof v === "string"
        ? [[prefix + key, v]]
        : Object.entries(leaves(v as Record<string, unknown>, prefix + key + ".")),
    ),
  );
}
const english = leaves(en),
  chinese = leaves(zh);
test("every page/module key has a nonempty Chinese translation with matching interpolation", () => {
  assert.deepEqual(Object.keys(chinese).sort(), Object.keys(english).sort());
  for (const [key, value] of Object.entries(english)) {
    assert.ok(chinese[key].trim(), key);
    const variables = (s: string) =>
      [...s.matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(variables(chinese[key]), variables(value), key);
    assert.ok(/^(app|pages|modules|common)\./.test(key), key);
  }
});
test("Chinese pages resolve directly without English fallback, including dynamic labels", async () => {
  const i18n = createInstance();
  await i18n.init({
    resources: { en: { translation: en }, "zh-CN": { translation: zh } },
    lng: "zh-CN",
    fallbackLng: false,
  });
  for (const key of Object.keys(english)) assert.equal(i18n.exists(key), true, key);
  assert.equal(i18n.t("pages.runs.create.previewExactRun"), "预览本次运行");
  assert.equal(i18n.t("modules.runTimeline.duration", { minutes: 2, seconds: 8 }), "2 分 8 秒");
  assert.equal(i18n.t("common.status.cancelled"), "已取消");
  await i18n.changeLanguage("en");
  assert.equal(i18n.t("common.status.cancelled"), "Cancelled");
});

// The editor must resolve exactly the same dotted paths as the runtime resource assembler.
test("i18n Ally file namespaces match the assembled nested resources", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { join, relative } = await import("node:path");
  const settings = JSON.parse(readFileSync(".vscode/settings.json", "utf8"));
  assert.equal(settings["i18n-ally.pathMatcher"], "{locale}/{namespaces}.json");
  assert.equal(settings["i18n-ally.namespace"], true);
  function files(root: string): string[] {
    return readdirSync(root, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? files(join(root, entry.name)) : [join(root, entry.name)],
    );
  }
  const base = "src/i18n/locales/en-US";
  const editor = Object.fromEntries(
    files(base)
      .filter((file) => file.endsWith(".json"))
      .flatMap((file) =>
        Object.entries(
          leaves(
            JSON.parse(readFileSync(file, "utf8")),
            relative(base, file)
              .replace(/\.json$/, "")
              .split(/[\\/]/)
              .join(".") + ".",
          ),
        ),
      ),
  );
  assert.deepEqual(editor, english);
});
