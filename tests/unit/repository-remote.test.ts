import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { Project } from "@/shared/contracts.mts";
import { ProcessManager } from "../../server/adapters/process.mts";
import { Repository } from "../../server/adapters/repository.mts";

it("fetches real HTTPS Git repositories and pins GitHub/GitLab source refs before checkout", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-remote-git-audit-"));
  const git = (args: string[]) =>
    execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const oldCA = process.env.GIT_SSL_CAINFO;
  const key = join(root, "key.pem"),
    cert = join(root, "cert.pem"),
    source = join(root, "source"),
    hosting = join(root, "hosting"),
    data = join(root, "data");
  mkdirSync(hosting);
  mkdirSync(data);
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "1",
      "-subj",
      "/CN=127.0.0.1",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  process.env.GIT_SSL_CAINFO = cert;
  git(["init", "-q", "-b", "main", source]);
  const commit = (text: string) => {
    writeFileSync(join(source, "app.txt"), text);
    git(["-C", source, "add", "."]);
    git([
      "-C",
      source,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      text,
    ]);
    return git(["-C", source, "rev-parse", "HEAD"]);
  };
  const first = commit("first");
  git(["clone", "--bare", "-q", source, join(hosting, "fixture.git")]);
  const backend = join(git(["--exec-path"]), "git-http-backend");
  let requests = 0;
  const http = createServer(
    { key: readFileSync(key), cert: readFileSync(cert) },
    async (req, res) => {
      requests++;
      const url = new URL(req.url!, "https://127.0.0.1");
      const input: Buffer[] = [];
      for await (const chunk of req) input.push(Buffer.from(chunk));
      const body = Buffer.concat(input);
      const child = spawn(backend, [], {
        env: {
          ...process.env,
          GIT_PROJECT_ROOT: hosting,
          GIT_HTTP_EXPORT_ALL: "1",
          PATH_INFO: url.pathname,
          QUERY_STRING: url.search.slice(1),
          REQUEST_METHOD: req.method!,
          CONTENT_TYPE: req.headers["content-type"] || "",
          CONTENT_LENGTH: String(body.length),
          REMOTE_ADDR: "127.0.0.1",
        },
      });
      const chunks: Buffer[] = [];
      child.stdout.on("data", (chunk) => chunks.push(chunk));
      child.stderr.resume();
      child.on("close", () => {
        const output = Buffer.concat(chunks),
          split = output.indexOf("\r\n\r\n");
        if (split < 0) {
          res.writeHead(500);
          res.end();
          return;
        }
        let status = 200;
        const headers: Record<string, string> = {};
        for (const line of output.subarray(0, split).toString().split("\r\n")) {
          const index = line.indexOf(":");
          const name = line.slice(0, index).toLowerCase(),
            value = line.slice(index + 1).trim();
          if (name === "status") status = Number(value.split(" ")[0]);
          else headers[name] = value;
        }
        res.writeHead(status, headers);
        res.end(output.subarray(split + 4));
      });
      // A CGI error response may close stdin before Git has sent its request body.
      child.stdin.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code !== "EPIPE") res.destroy(error);
      });
      child.stdin.end(body);
    },
  );
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const port = (http.address() as { port: number }).port,
    pm = new ProcessManager();
  const repository = new Repository(data, pm);
  try {
    const project = (provider: "github" | "gitlab") =>
      Project.parse({
        id: provider,
        name: provider,
        source: {
          kind: "remote",
          remoteUrl: `https://127.0.0.1:${port}/fixture.git`,
          provider,
          defaultRef: "main",
        },
      });
    const github = project("github"),
      preview = await repository.preview(github);
    expect(preview.baseCommit).toBe(first);
    const second = commit("second");
    git(["-C", source, "push", join(hosting, "fixture.git"), "main"]);
    const gitlab = await repository.preview(project("gitlab"));
    expect(gitlab.baseCommit).toBe(second);
    const frozen = await repository.confirm(github, preview.preflightToken);
    const checkout = await repository.checkout(
      "run-pinned",
      frozen.repoRoot,
      frozen.baseCommit,
      new AbortController().signal,
    );
    expect(readFileSync(join(checkout, "app.txt"), "utf8")).toBe("first");
    expect(git(["-C", checkout, "rev-parse", "HEAD"])).toBe(first);
    expect(requests).toBeGreaterThan(3);
    await expect(
      repository.preview({
        ...github,
        source: { ...github.source, remoteUrl: `https://127.0.0.1:${port}/missing.git` },
      }),
    ).rejects.toThrow(/Git operation failed/);
  } finally {
    pm.close();
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
    if (oldCA === undefined) delete process.env.GIT_SSL_CAINFO;
    else process.env.GIT_SSL_CAINFO = oldCA;
    rmSync(root, { recursive: true, force: true });
  }
}, 20000);
