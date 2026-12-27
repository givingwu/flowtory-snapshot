// Assemble page/module resource files without flattening their public nested keypaths.
import enApp from "@/i18n/locales/en-US/app.json" with { type: "json" };
import enCommon from "@/i18n/locales/en-US/common.json" with { type: "json" };
import enModulesAgentcapabilities from "@/i18n/locales/en-US/modules/agentCapabilities.json" with {
  type: "json",
};
import enModulesCapabilities from "@/i18n/locales/en-US/modules/capabilities.json" with {
  type: "json",
};
import enModulesProfile from "@/i18n/locales/en-US/modules/profile.json" with { type: "json" };
import enModulesRuntimeline from "@/i18n/locales/en-US/modules/runTimeline.json" with {
  type: "json",
};
import enModulesSkills from "@/i18n/locales/en-US/modules/skills.json" with { type: "json" };
import enModulesStepinspector from "@/i18n/locales/en-US/modules/stepInspector.json" with {
  type: "json",
};
import enPagesAgents from "@/i18n/locales/en-US/pages/agents.json" with { type: "json" };
import enEnvironments from "@/i18n/locales/en-US/pages/environments.json" with { type: "json" };
import enPagesHome from "@/i18n/locales/en-US/pages/home.json" with { type: "json" };
import enPagesProjects from "@/i18n/locales/en-US/pages/projects.json" with { type: "json" };
import enPagesRuns from "@/i18n/locales/en-US/pages/runs.json" with { type: "json" };
import enPagesWorkflows from "@/i18n/locales/en-US/pages/workflows.json" with { type: "json" };
import zhApp from "@/i18n/locales/zh-CN/app.json" with { type: "json" };
import zhCommon from "@/i18n/locales/zh-CN/common.json" with { type: "json" };
import zhModulesAgentcapabilities from "@/i18n/locales/zh-CN/modules/agentCapabilities.json" with {
  type: "json",
};
import zhModulesCapabilities from "@/i18n/locales/zh-CN/modules/capabilities.json" with {
  type: "json",
};
import zhModulesProfile from "@/i18n/locales/zh-CN/modules/profile.json" with { type: "json" };
import zhModulesRuntimeline from "@/i18n/locales/zh-CN/modules/runTimeline.json" with {
  type: "json",
};
import zhModulesSkills from "@/i18n/locales/zh-CN/modules/skills.json" with { type: "json" };
import zhModulesStepinspector from "@/i18n/locales/zh-CN/modules/stepInspector.json" with {
  type: "json",
};
import zhPagesAgents from "@/i18n/locales/zh-CN/pages/agents.json" with { type: "json" };
import zhEnvironments from "@/i18n/locales/zh-CN/pages/environments.json" with { type: "json" };
import zhPagesHome from "@/i18n/locales/zh-CN/pages/home.json" with { type: "json" };
import zhPagesProjects from "@/i18n/locales/zh-CN/pages/projects.json" with { type: "json" };
import zhPagesRuns from "@/i18n/locales/zh-CN/pages/runs.json" with { type: "json" };
import zhPagesWorkflows from "@/i18n/locales/zh-CN/pages/workflows.json" with { type: "json" };
/** en-US resources share identical leaf keys and interpolation contracts. */
export const en = {
  app: enApp,
  pages: {
    environments: enEnvironments,
    projects: enPagesProjects,
    runs: enPagesRuns,
    agents: enPagesAgents,
    workflows: enPagesWorkflows,
    home: enPagesHome,
  },
  modules: {
    profile: enModulesProfile,
    runTimeline: enModulesRuntimeline,
    stepInspector: enModulesStepinspector,
    agentCapabilities: enModulesAgentcapabilities,
    skills: enModulesSkills,
    capabilities: enModulesCapabilities,
  },
  common: enCommon,
};
/** zh-CN resources share identical leaf keys and interpolation contracts. */
export const zh = {
  app: zhApp,
  pages: {
    environments: zhEnvironments,
    projects: zhPagesProjects,
    runs: zhPagesRuns,
    agents: zhPagesAgents,
    workflows: zhPagesWorkflows,
    home: zhPagesHome,
  },
  modules: {
    profile: zhModulesProfile,
    runTimeline: zhModulesRuntimeline,
    stepInspector: zhModulesStepinspector,
    agentCapabilities: zhModulesAgentcapabilities,
    skills: zhModulesSkills,
    capabilities: zhModulesCapabilities,
  },
  common: zhCommon,
};
