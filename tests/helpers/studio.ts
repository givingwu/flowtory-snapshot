import { readFileSync } from "node:fs";
import { type APIRequestContext, expect } from "@playwright/test";

const defaults = JSON.parse(readFileSync("shared/default-studio.json", "utf8"));

/** Restore only the disposable browser server; preceding suites may replace its workflows. */
export async function resetStudio(request: APIRequestContext) {
  const { token } = await (await request.get("/api/session")).json();
  const current = await (await request.get("/api/state")).json();
  const response = await request.post("/api/state", {
    headers: { Origin: process.env.FLOWTORY_E2E_ORIGIN!, "X-Flowcraft-Token": token },
    data: { state: structuredClone(defaults), expectedRevision: current.revision },
  });
  expect(response.ok()).toBeTruthy();
}
