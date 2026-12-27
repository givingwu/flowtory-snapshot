import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { RunEngine } from "../../server/engine/engine.mts";
import { Storage } from "../../server/storage/store.mts";

it("SIGKILL recovery marks a real launched operation unknown and never launches it again", async () => {
  const root = mkdtempSync(join(tmpdir(), "flowtory-crash-audit-")),
    repo = join(root, "repo"),
    data = join(root, "data"),
    marker = join(root, "launches");
  mkdirSync(repo);
  execFileSync("git", ["init", "-q", repo]);
  writeFileSync(join(repo, "app.txt"), "fixture");
  execFileSync("git", ["-C", repo, "add", "."]);
  execFileSync("git", [
    "-C",
    repo,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "fixture",
  ]);
  const launch = [
    process.execPath,
    "-e",
    `require('fs').appendFileSync(${JSON.stringify(marker)},'launch\\n');console.log(JSON.stringify({id:'job-1',status:'running'}))`,
  ];
  const poll = [
    process.execPath,
    "-e",
    "console.log(JSON.stringify({id:'job-1',status:'running'}))",
  ];
  const script = `import {Storage} from ${JSON.stringify(resolve("server/storage/store.mts"))};import {RunEngine} from ${JSON.stringify(resolve("server/engine/engine.mts"))};
const storage=new Storage(${JSON.stringify(data)}),engine=new RunEngine(storage);
storage.saveSetting('studio',{mcpServers:[],environments:[{id:'private',name:'private',revision:1,kind:'local',target:${JSON.stringify(root)},enabled:true,allowedOperations:['remote.job'],envNames:[]}]},0);
const workflow={schemaVersion:2,id:'crash',name:'crash',revision:1,agents:[],steps:[{id:'gate',title:'gate',type:'human.approval',dependsOn:[],capabilityProfile:'none',config:{}},{id:'launch',title:'launch',type:'remote.job',dependsOn:[],capabilityProfile:'read-only',config:{environmentId:'private',argv:${JSON.stringify(launch)},pollArgv:${JSON.stringify(poll)},pollIntervalSeconds:1}}]};
const draft={project:{id:'p',name:'p',source:{kind:'local',localPath:${JSON.stringify(repo)}}},workflow,task:'disposable crash verification',criteria:[{id:'AC',description:'check',command:[process.execPath,'-e','console.log(1)'],required:true}],userId:'fixture',humanMinutes:null};
const preview=await engine.preview(draft);const run=await engine.start({...draft,preflightToken:preview.preflightToken,confirmed:true,idempotencyKey:'create-crash-fixture'});
let busy=false;const timer=setInterval(async()=>{if(busy)return;busy=true;try{const s=storage.get(run.id);if(s.status==='awaiting_approval'){const a=s.approvals.find(a=>a.status==='pending');await engine.decision(s.id,{approvalId:a.id,operationDigest:a.operationDigest,expectedRevision:s.revision,actor:'fixture',decision:'approve',idempotencyKey:'approve-'+a.id});}if(s.operations[0]?.externalRef==='job-1'){clearInterval(timer);console.log('launched:'+s.id);}}finally{busy=false;}},20);`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let recovered: Storage | undefined, engine: RunEngine | undefined;
  try {
    const id = await new Promise<string>((done, reject) => {
      let stdout = "",
        stderr = "";
      const timer = setTimeout(() => reject(Error("Crash setup timed out: " + stderr)), 10000);
      child.stderr.on("data", (chunk) => (stderr += String(chunk)));
      child.stdout.on("data", (chunk) => {
        stdout += String(chunk);
        const match = /launched:(run-[\w-]+)/.exec(stdout);
        if (match) {
          clearTimeout(timer);
          done(match[1]);
        }
      });
      child.once("exit", () => {
        clearTimeout(timer);
        reject(Error("Crash setup exited: " + stderr));
      });
    });
    const closed = new Promise<void>((done) => child.once("exit", () => done()));
    child.kill("SIGKILL");
    await closed;
    recovered = new Storage(data);
    engine = new RunEngine(recovered);
    const state = recovered.get(id)!;
    expect(state.status).toBe("interrupted");
    expect(state.attempts.at(-1)?.status).toBe("interrupted");
    expect(state.operations[0]).toMatchObject({ status: "unknown", externalRef: "job-1" });
    await new Promise((r) => setTimeout(r, 1100));
    expect(readFileSync(marker, "utf8")).toBe("launch\n");
    expect(recovered.get(id)?.status).toBe("interrupted");
  } finally {
    if (child.exitCode === null && !child.signalCode) {
      const closed = new Promise<void>((r) => child.once("exit", () => r()));
      child.kill("SIGKILL");
      await closed;
    }
    await engine?.close();
    recovered?.close();
    rmSync(root, { recursive: true, force: true });
  }
}, 15000);
