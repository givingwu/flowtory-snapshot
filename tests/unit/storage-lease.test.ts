import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";
import { Storage } from "../../server/storage/store.mts";

type Reply = { state: "ready" | "owner" | "blocked" | "collected"; error?: string };
function reply(child: ChildProcess): Promise<Reply> {
  return new Promise((done, reject) => {
    const timer = setTimeout(() => finish(Error("Lease fixture response timeout")), 4000);
    const onMessage = (value: Reply) => finish(undefined, value);
    const onExit = () => finish(Error("Lease fixture exited before replying"));
    const onError = (error: Error) => finish(error);
    function finish(error?: Error, value?: Reply) {
      clearTimeout(timer);
      child.off("message", onMessage);
      child.off("exit", onExit);
      child.off("error", onError);
      if (error) reject(error);
      else done(value!);
    }
    child.once("message", onMessage);
    child.once("exit", onExit);
    child.once("error", onError);
  });
}
async function fixture(root: string) {
  // The handler keeps Storage reachable, like the real API/engine. An idle interval
  // with no reference allowed GC to close SQLite and made the old test flaky.
  const script = `
    import { Storage } from ${JSON.stringify(resolve("server/storage/store.mts"))};
    let storage;
    process.on("message", (command) => {
      if (command === "start") {
        try {
          storage = new Storage(${JSON.stringify(root)});
          setImmediate(() => { global.gc(); process.send({ state: "owner" }); });
        } catch (error) {
          process.send({ state: "blocked", error: error.message });
        }
      } else if (command === "collect") {
        global.gc();
        process.send({ state: storage ? "collected" : "blocked" });
      }
    });
    process.send({ state: "ready" });
  `;
  const child = spawn(process.execPath, ["--expose-gc", "--input-type=module", "-e", script], {
    stdio: ["ignore", "ignore", "pipe", "ipc"],
  });
  try {
    expect(await reply(child)).toEqual({ state: "ready" });
  } catch (error) {
    await stop(child);
    throw error;
  }
  return {
    child,
    async send(command: "start" | "collect") {
      const result = reply(child);
      child.send(command);
      return result;
    },
  };
}
async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode) return;
  const closed = new Promise<void>((done) => child.once("exit", () => done()));
  child.kill("SIGKILL");
  await closed;
}

test("a live service retains its SQLite lease across GC and recovery follows SIGKILL", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-lease-"));
  let owner: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    owner = await fixture(root);
    expect(await owner.send("start")).toEqual({ state: "owner" });
    for (let i = 0; i < 5; i++) {
      expect(await owner.send("collect")).toEqual({ state: "collected" });
    }
    expect(() => new Storage(root)).toThrow(/Another Flowtory/);
    await stop(owner.child);
    const recovered = new Storage(root);
    try {
      expect(recovered.list()).toEqual([]);
    } finally {
      recovered.close();
    }
  } finally {
    if (owner) await stop(owner.child);
    rmSync(root, { recursive: true, force: true });
  }
});

test("simultaneous native services cannot both claim a fresh data directory", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-lease-race-"));
  const owners: Awaited<ReturnType<typeof fixture>>[] = [];
  try {
    // Both native processes finish importing before either is allowed to open SQLite.
    owners.push(await fixture(root));
    owners.push(await fixture(root));
    const results = await Promise.all(owners.map((owner) => owner.send("start")));
    expect(results.map((result) => result.state).sort()).toEqual(["blocked", "owner"]);
    expect(results.find((result) => result.state === "blocked")?.error).toMatch(/Another Flowtory/);
    const index = results.findIndex((result) => result.state === "owner");
    await stop(owners[index].child);
    // The losing process can recover the same on-disk directory after owner death.
    expect(await owners[1 - index].send("start")).toEqual({ state: "owner" });
  } finally {
    await Promise.all(owners.map((owner) => stop(owner.child)));
    rmSync(root, { recursive: true, force: true });
  }
});

test("a rejected same-process claimant cannot release the owner's lock", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-lease-local-"));
  const owner = new Storage(root);
  let ownerClosed = false;
  let contender: Awaited<ReturnType<typeof fixture>> | undefined;
  try {
    expect(() => new Storage(root)).toThrow(/Another Flowtory/);
    contender = await fixture(root);
    expect(await contender.send("start")).toMatchObject({ state: "blocked" });
    owner.close();
    ownerClosed = true;
    expect(await contender.send("start")).toEqual({ state: "owner" });
  } finally {
    if (!ownerClosed) owner.close();
    if (contender) await stop(contender.child);
    rmSync(root, { recursive: true, force: true });
  }
});
