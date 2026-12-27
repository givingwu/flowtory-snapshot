'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {Runtime,terminateChildren}=require('./runtime-core.js');
test('live built-in workflow pauses at a gate, writes only in worktree and verifies real evidence',{skip:process.env.FLOWTORY_LIVE_SMOKE!=='1',timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'flowtory-smoke-'));t.after(()=>{terminateChildren();fs.rmSync(temp,{recursive:true,force:true})});const repo=path.join(temp,'repo');fs.mkdirSync(repo);execFileSync('git',['init','-q',repo]);fs.writeFileSync(path.join(repo,'README.md'),'Disposable smoke fixture\n');execFileSync('git',['-C',repo,'add','README.md']);execFileSync('git',['-C',repo,'-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture']);
 const runtime=new Runtime({dataDir:path.join(temp,'data')});
 const steps=['planning','gate-plan','implementation','testgen','verification'].map(id=>({id,title:id,role:'Tester',model:'codex',skills:[],description:'Use only this disposable test fixture.',output:'summary'}));
 const state=runtime.start({repoPath:repo,task:'Create greeting.txt containing exactly HELLO followed by one newline. Do not edit other files.',templateId:'smoke',workflow:{schema:'flowcraft.workflow.v1',templateId:'smoke',name:'Smoke',steps},criteria:[{id:'AC-1',description:'greeting.txt contains exactly HELLO followed by one newline',command:[process.execPath,'-e','process.exit(require("node:fs").readFileSync("greeting.txt","utf8")==="HELLO\\n"?0:1)']}],humanMinutes:null,userId:null,reuse:null});
 while(state.record.endedAt===null){if(state.status==='awaiting_approval')runtime.approve(state.record.id);await new Promise(r=>setTimeout(r,300))}
 assert.equal(state.record.outcome,'pass','Real runtime did not verify the fixture; inspect provider access separately.');assert.equal(fs.existsSync(path.join(repo,'greeting.txt')),false);assert.equal(state.checks[0].passed,true);assert.ok(state.events.some(e=>e.step==='gate-plan'&&e.type==='approved'));
});
