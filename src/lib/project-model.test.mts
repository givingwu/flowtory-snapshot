import assert from "node:assert/strict";
import { test } from "vitest";
import { migrateProjects, ProjectSchema, StoreSchema } from "@/lib/workflow-model.ts";

test("legacy multi-folder project is split without dropping folders or old primary identity", () => {
  const input = {
    projects: [
      {
        id: "old",
        name: "Old",
        target: "/b",
        folders: [
          { name: "a", path: "/a" },
          { name: "b", path: "/b" },
        ],
      },
    ],
  };
  const result = migrateProjects(input) as {
    projects: Array<{ id: string; source: { localPath: string } }>;
  };
  assert.equal(result.projects.length, 2);
  assert.equal(result.projects.find((p) => p.id === "old")?.source.localPath, "/b");
  assert.equal(input.projects[0].folders.length, 2);
});
test("Project source discriminates local folders from remote providers", () => {
  for (const provider of ["github", "gitlab"])
    assert.ok(
      ProjectSchema.safeParse({
        id: "p",
        name: "p",
        source: {
          kind: "remote",
          remoteUrl: "https://git.example/team/repo",
          provider,
          defaultRef: "main",
        },
      }).success,
    );
  assert.equal(
    ProjectSchema.safeParse({
      id: "p",
      name: "p",
      source: { kind: "local", localPath: "/repo", remoteUrl: "https://example.com" },
    }).success,
    false,
  );
  assert.equal(
    StoreSchema.shape.projects.safeParse([{ id: "p", name: "p", folders: [], target: "/repo" }])
      .success,
    false,
  );
});
