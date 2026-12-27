import { expect, test } from "vitest";
import { minimalEnv } from "../../server/adapters/process.mts";

test("AI credentials are absent from command environments unless explicitly referenced", () => {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "not-a-real-key-environment-fixture";
  try {
    expect(minimalEnv().OPENAI_API_KEY).toBeUndefined();
    expect(minimalEnv(["OPENAI_API_KEY"]).OPENAI_API_KEY).toBe(
      "not-a-real-key-environment-fixture",
    );
  } finally {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
});
