'use strict';

// The v1 canvas is intentionally compiled to a restricted, auditable subset.
const required = ['analysis', 'planning', 'implementation', 'testgen', 'verification', 'approval'];
const annotations = new Set(['jira-reader', 'acceptance-criteria', 'repo-scout', 'task-planner', 'risk-rules', 'repo-edit', 'test-runner', 'test-author', 'evidence-check', 'read-only-review', 'pull-request', 'approval-gate']);

function compileWorkflow(workflow) {
  if (!workflow || workflow.schema !== 'flowcraft.workflow.v1' || !Array.isArray(workflow.steps) || !workflow.steps.length || workflow.steps.length > 30) throw new Error('无效的工作流定义');
  const steps = workflow.steps.map((step) => {
    if (!step || typeof step.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(step.id) || typeof step.title !== 'string' || !step.title.trim() || typeof step.role !== 'string' || !step.role.trim() || !Array.isArray(step.skills)) throw new Error('工作流步骤缺少有效 ID、名称、角色或能力');
    if (step.model && step.model !== 'codex') throw new Error(`步骤 ${step.id} 的 ${step.model} 供应商尚未接入；请选择 Codex 默认模型`);
    if (step.modelId && (typeof step.modelId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(step.modelId))) throw new Error(`步骤 ${step.id} 的模型名称无效`);
    if (step.skills.some((skill) => typeof skill !== 'string' || !annotations.has(skill))) throw new Error(`步骤 ${step.id} 包含尚未接入的 Skill；当前仅支持内置标签`);
    if (step.id.startsWith('decision-') && (!step.decision || typeof step.decision.contains !== 'string' || !step.decision.contains.trim() || step.decision.contains.length > 200)) throw new Error(`条件节点 ${step.id} 需要填写匹配文本`);
    return { ...(step.id.startsWith('decision-') ? { decision: { contains: step.decision.contains.trim() } } : {}), id: step.id, title: step.title.trim().slice(0, 200), role: step.role.trim().slice(0, 100), model: 'codex', modelId: step.modelId || null, skills: [...step.skills], description: String(step.description || '').slice(0, 2000), output: String(step.output || '').slice(0, 1000), parallel: step.parallel === true };
  });
  if (new Set(steps.map((step) => step.id)).size !== steps.length) throw new Error('工作流步骤 ID 不能重复');
  for (const step of steps) {
    if (!required.includes(step.id) && !/^(custom|parallel|gate|join|decision)-[a-zA-Z0-9_-]+$/.test(step.id)) throw new Error(`步骤 ${step.id} 类型尚不支持`);
    if (step.parallel !== step.id.startsWith('parallel-')) throw new Error(`步骤 ${step.id} 的并行标记无效；仅只读并行任务可并行`);
  }
  if (workflow.edges === undefined && steps.some(step => step.id.startsWith('join-'))) throw new Error('汇合节点需要启用连线并配置并行分支');
  const graph = workflow.edges === undefined ? null : compileGraph(steps, workflow.edges);
  const snapshot = { ...(graph || {}), schema: workflow.schema, templateId: String(workflow.templateId || '').slice(0, 200), sourceTemplateId: String(workflow.sourceTemplateId || '').slice(0, 200), name: String(workflow.name || '').slice(0, 200), steps };
  if(workflow.studioSnapshot){
    const {FlowSchema,AgentSchema}=require('../src/lib/workflow-model.ts');
    const original=FlowSchema.parse(workflow.studioSnapshot.workflow);
    const agents=AgentSchema.array().parse(workflow.studioSnapshot.agents);
    if(original.steps.some(step=>!agents.some(agent=>agent.id===step.agentId)))throw new Error('Studio snapshot is missing a bound agent');
    snapshot.studioSnapshot={workflow:original,agents};
  }
  return snapshot;
}

// Non-loop edges form a DAG; each explicit back edge has a finite traversal budget.
function compileGraph(steps, inputEdges) {
  if (!Array.isArray(inputEdges) || inputEdges.length > 100) throw new Error('连线必须是最多 100 条的数组');
  const ids = new Set(steps.map(x => x.id));
  const keys = new Set();
  const edges = inputEdges.map((edge, index) => {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to)) throw new Error(`连线 ${index + 1} 引用了不存在的步骤`);
    if (!['always', 'pass', 'fail', 'review'].includes(edge.condition)) throw new Error(`连线 ${index + 1} 的条件无效`);
    const loop = edge.loop === true;
    if (edge.from === edge.to && !loop) throw new Error('自连线必须配置为受限循环');
    if (loop && (!Number.isInteger(edge.maxIterations) || edge.maxIterations < 1 || edge.maxIterations > 10)) throw new Error('循环次数必须为 1 到 10');
    const key = `${edge.from}\0${edge.to}\0${edge.condition}\0${loop}`;
    if (keys.has(key)) throw new Error('不能添加重复连线'); keys.add(key);
    return { id: `edge-${index + 1}`, from: edge.from, to: edge.to, condition: edge.condition, loop, ...(loop ? { maxIterations: edge.maxIterations } : {}) };
  });
  const indegree = new Map(steps.map(x => [x.id, 0]));
  edges.filter(e => !e.loop).forEach(e => indegree.set(e.to, indegree.get(e.to) + 1));
  const roots = steps.filter(x => indegree.get(x.id) === 0).map(x => x.id);
  if (roots.length !== 1) throw new Error('连线图必须有且仅有一个起点；请连接全部步骤');
  const queue = [...roots], visited = [];
  while (queue.length) {
    const id = queue.shift(); visited.push(id);
    for (const edge of edges.filter(e => !e.loop && e.from === id)) {
      indegree.set(edge.to, indegree.get(edge.to) - 1);
      if (!indegree.get(edge.to)) queue.push(edge.to);
    }
  }
  if (visited.length !== steps.length) throw new Error('普通连线不能构成循环；请将回边标记为循环并设置上限');
  const parallelRegions = [];
  const ordinary = edges.filter(edge => !edge.loop);
  for (const join of steps.filter(step => step.id.startsWith('join-'))) {
    const incoming = ordinary.filter(edge => edge.to === join.id);
    if (incoming.length < 2) throw new Error(`汇合 ${join.id} 需要至少两个并行分支`);
    const candidates = [];
    for (const fork of steps) {
      const outgoing = edges.filter(edge => edge.from === fork.id);
      if (outgoing.length < 2 || outgoing.some(edge => edge.loop || !edge.to.startsWith('parallel-')) || new Set(outgoing.map(edge => edge.condition)).size !== 1) continue;
      const sets = []; let valid = true;
      for (const first of outgoing) {
        const members = new Set(), todo = [first.to];
        while (todo.length && valid) {
          const id = todo.pop(); if (id === join.id || members.has(id)) continue;
          const step = steps.find(item => item.id === id);
          if (!step || !/^(parallel|custom|decision)-/.test(id)) { valid = false; break; }
          members.add(id);
          const next = edges.filter(edge => edge.from === id);
          if (!next.length || next.some(edge => edge.loop)) { valid = false; break; }
          if (id.startsWith('decision-')) {
            if (next.length !== 2 || next.filter(edge => edge.condition === 'pass').length !== 1 || next.filter(edge => edge.condition === 'fail').length !== 1) { valid = false; break; }
          } else if (next.length !== 1 || !['always', 'pass'].includes(next[0].condition)) { valid = false; break; }
          next.forEach(edge => todo.push(edge.to));
        }
        sets.push(members);
      }
      if (!valid || sets.some((set, i) => sets.some((other, j) => i !== j && [...set].some(id => other.has(id))))) continue;
      for (let i = 0; i < sets.length && valid; i++) {
        const members = sets[i]; const first = outgoing[i].to;
        if (![...members].some(id => ordinary.some(edge => edge.from === id && edge.to === join.id))) { valid = false; break; }
        for (const id of members) {
          if (edges.some(edge => edge.loop && (edge.from === id || edge.to === id))) { valid = false; break; }
          if (ordinary.some(edge => edge.to === id && !members.has(edge.from) && !(id === first && edge.from === fork.id))) { valid = false; break; }
        }
      }
      const all = new Set(sets.flatMap(set => [...set]));
      if (incoming.some(edge => !all.has(edge.from))) valid = false;
      if (valid) candidates.push({ fork: fork.id, join: join.id, branches: outgoing.map(edge => edge.to), branchNodes: sets.map(set => [...set]) });
    }
    if (candidates.length !== 1) throw new Error(`汇合 ${join.id} 需要一个分叉、至少两个互不交叉且最终到达汇合的只读分支；分支内不支持循环、人工关卡或写入`);
    const region = candidates[0];
    if (parallelRegions.some(existing => existing.fork === region.fork || existing.branchNodes.flat().some(id => region.branchNodes.flat().includes(id)))) throw new Error('并行区域不能重叠或嵌套');
    parallelRegions.push(region);
  }
  return { edges, entryStepId: roots[0], parallelRegions };
}

module.exports = { compileWorkflow };
