// Locale changes must rerender hook consumers even when their parent props do not change.
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Verdict } from "@/components/workspace/ui";
import i18n from "@/i18n";

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});
it("updates status copy through useTranslation without remounting", async () => {
  await i18n.changeLanguage("en");
  render(<Verdict value="pass" />);
  expect(screen.getByText("Pass")).toBeVisible();
  await act(async () => {
    await i18n.changeLanguage("zh-CN");
  });
  expect(screen.getByText("通过")).toBeVisible();
  expect(screen.queryByText("Pass")).not.toBeInTheDocument();
});
