'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
function sourceOf(source) {
  if (!source || typeof source !== 'object') throw Error('Project source is required');
  if (source.kind === 'local') {
    if (typeof source.localPath !== 'string' || !path.isAbsolute(source.localPath) || source.remoteUrl) throw Error('Local project needs an absolute folder');
    return {kind:'local',localPath:fs.realpathSync(source.localPath)};
  }
  if (source.kind !== 'remote' || typeof source.remoteUrl !== 'string' || source.localPath) throw Error('Choose local or remote project source');
  const url=source.remoteUrl;
  if (!/^(https:\/\/|ssh:\/\/|git@[\w.-]+:)/.test(url) || /[\s\x00-\x1f]/.test(url)) throw Error('Use an HTTPS or SSH Git URL');
  if (url.includes('://')) { const parsed=new URL(url); if(parsed.password || (parsed.protocol==='https:' && parsed.username)) throw Error('Do not include credentials in repository URLs'); }
  const provider=source.provider || 'generic';
  if (!['github','gitlab','generic'].includes(provider)) throw Error('Unsupported repository provider');
  const defaultRef=source.defaultRef || 'HEAD';
  if (typeof defaultRef!=='string' || defaultRef.startsWith('-') || /[\s\x00-\x1f]/.test(defaultRef)) throw Error('Invalid repository ref');
  return {kind:'remote',remoteUrl:url,provider,defaultRef};
}
async function prepareProject(runtime, project) {
  if (!project || typeof project.id!=='string' || !project.id || typeof project.name!=='string' || !project.name.trim()) throw Error('Project identity is required');
  const source=sourceOf(project.source);
  let repoPath;
  if(source.kind==='local') {
    const root=await runtime.process('git',['-C',source.localPath,'rev-parse','--show-toplevel']);
    if(root.error) throw Error('This folder is not a Git repository with a commit');
    repoPath=fs.realpathSync(root.stdout.trim());
    if(repoPath!==source.localPath) throw Error('Select the Git repository root explicitly: '+repoPath);
  } else {
    const cache=path.join(runtime.dataDir,'repositories');fs.mkdirSync(cache,{recursive:true,mode:0o700});
    repoPath=path.join(cache,crypto.createHash('sha256').update(source.remoteUrl).digest('hex'));
    const result=fs.existsSync(repoPath)
      ? await runtime.process('git',['-C',repoPath,'fetch','--prune','origin'],{timeout:120000})
      : await runtime.process('git',['clone','--mirror','--',source.remoteUrl,repoPath],{timeout:120000});
    if(result.error) throw Error('Cannot fetch remote repository; check URL, network and existing Git credentials');
  }
  const ref=source.kind==='remote'?source.defaultRef:'HEAD';
  const head=await runtime.process('git',['-C',repoPath,'rev-parse','--verify',ref+'^{commit}']);
  if(head.error) throw Error('Selected ref has no accessible commit');
  const status=source.kind==='local'?await runtime.process('git',['-C',repoPath,'status','--porcelain']):{stdout:'',error:false};
  if(status.error) throw Error('Cannot inspect source changes');
  const snapshot={id:project.id,name:project.name.trim(),source};
  const payload={projectSnapshot:snapshot,repoPath,baseCommit:head.stdout.trim(),resolvedRef:ref,dirty:!!status.stdout,expiresAt:Date.now()+15*60*1000};
  const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature=crypto.createHmac('sha256',runtime.preflightSecret).update(encoded).digest('hex');
  return {...payload,preflightToken:encoded+'.'+signature};
}
function verifyPreflight(runtime, project, token) {
  if(typeof token!=='string') throw Error('Preview the project before starting');
  const [encoded,signature]=token.split('.');
  const expected=crypto.createHmac('sha256',runtime.preflightSecret).update(encoded||'').digest('hex');
  if(!signature || signature.length!==expected.length || !crypto.timingSafeEqual(Buffer.from(signature),Buffer.from(expected))) throw Error('Project preview is invalid; preview again');
  const data=JSON.parse(Buffer.from(encoded,'base64url').toString());
  if(data.expiresAt<Date.now() || JSON.stringify(data.projectSnapshot)!==JSON.stringify({id:project.id,name:project.name.trim(),source:sourceOf(project.source)})) throw Error('Project changed or preview expired; preview again');
  return data;
}
module.exports={sourceOf,prepareProject,verifyPreflight};
