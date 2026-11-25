/**
 * Flow adapters let any prototype area drive the shared runthrough player.
 * A flow owns everything route- and fixture-specific; the player in
 * contexts/PrototypeRunthrough.jsx stays generic.
 *
 * Flow shape (every method except `resolveScenario` is optional):
 *   id                                     unique string
 *   resolveScenario(scenarioKey, options)  -> scenario | null
 *   refreshScenario(scenario, options)     -> scenario | null
 *   matchesLocation(scenario, location)    -> boolean
 *   getMismatchBehavior(scenario, loc)     -> 'clear' | 'clear-params' | 'keep'
 *   buildPath(scenario, options)           -> string | null  deep-link / timeline home
 *   buildStartPath(scenario, options)      -> string | null  replay start; falls back to startPath then buildPath
 *   getResetKey(location)                  -> string | null
 *   resolveCursorSelectors(targetId)       -> string[] | null
 *
 * Page stories declare `startPath` plus beat `navigateTo` (see
 * prototypeRunthroughBuildPageScenario). The player navigates those itself.
 * Same-page stories omit them and keep using a view controller.
 *
 * A resolved scenario is tagged with `flowId`. `controllerKey` is only required
 * when a view applies checkpoints (editor/run-history). Page-only stories skip it.
 */

import {
  prototypeRunthroughBuildUrl,
  prototypeRunthroughScenarioCoversPath,
} from './prototypeRunthroughPages.js';

const PROTOTYPE_RUNTHROUGH_SCENARIO_CACHE = new Map();

export function prototypeRunthroughCacheScenario(scenario) {
  if (!scenario?.id) return scenario;
  PROTOTYPE_RUNTHROUGH_SCENARIO_CACHE.set(scenario.id, scenario);
  return scenario;
}

export function prototypeRunthroughGetCachedScenario(scenarioKey) {
  return PROTOTYPE_RUNTHROUGH_SCENARIO_CACHE.get(scenarioKey) ?? null;
}

export function prototypeRunthroughFindFlow(flows, flowId) {
  if (!flowId) return null;
  return (flows ?? []).find((flow) => flow.id === flowId) ?? null;
}

/** Asks each flow to claim `scenarioKey`, tagging the winner with its flow id. */
export function prototypeRunthroughResolveWithFlows(flows, scenarioKey, options = {}) {
  if (!scenarioKey) return null;

  const candidates = flows ?? [];
  for (let index = 0; index < candidates.length; index += 1) {
    const flow = candidates[index];
    const scenario = flow.resolveScenario?.(scenarioKey, options) ?? null;
    if (scenario) {
      return prototypeRunthroughCacheScenario({ ...scenario, flowId: flow.id });
    }
  }

  return prototypeRunthroughGetCachedScenario(scenarioKey);
}

/**
 * Rebuilds the active scenario from its flow so edits to fixtures aren't masked
 * by a previously cached completedCheckpoint.
 */
export function prototypeRunthroughRefreshWithFlows(flows, scenario, options = {}) {
  if (!scenario) return null;

  const flow = prototypeRunthroughFindFlow(flows, scenario.flowId);
  if (!flow) return null;

  const refreshed = flow.refreshScenario?.(scenario, options)
    ?? flow.resolveScenario?.(scenario.id, options)
    ?? null;
  if (!refreshed) return null;

  return prototypeRunthroughCacheScenario({ ...refreshed, flowId: flow.id });
}

export function prototypeRunthroughBuildPathWithFlows(flows, scenario, options = {}) {
  const flow = prototypeRunthroughFindFlow(flows, scenario?.flowId);
  const fromFlow = flow?.buildPath?.(scenario, options) ?? null;
  if (fromFlow) return fromFlow;
  if (scenario?.startPath) return prototypeRunthroughBuildUrl(scenario.startPath, scenario.id);
  return null;
}

/** Path to rewind to before playing from beat 0. Same as buildPath unless the flow spans pages. */
export function prototypeRunthroughBuildStartPathWithFlows(flows, scenario, options = {}) {
  const flow = prototypeRunthroughFindFlow(flows, scenario?.flowId);
  const fromFlow = flow?.buildStartPath?.(scenario, options) ?? null;
  if (fromFlow) return fromFlow;
  if (scenario?.startPath) return prototypeRunthroughBuildUrl(scenario.startPath, scenario.id);
  return flow?.buildPath?.(scenario, options) ?? null;
}

export function prototypeRunthroughScenarioMatchesFlowLocation(flows, scenario, location) {
  const flow = prototypeRunthroughFindFlow(flows, scenario?.flowId);
  if (flow?.matchesLocation) return flow.matchesLocation(scenario, location);
  if (scenario?.startPath || scenario?.beats?.some((beat) => beat.navigateTo)) {
    return prototypeRunthroughScenarioCoversPath(scenario, location.pathname);
  }
  return true;
}

export function prototypeRunthroughGetMismatchBehavior(flows, scenario, location) {
  const flow = prototypeRunthroughFindFlow(flows, scenario?.flowId);
  return flow?.getMismatchBehavior?.(scenario, location) ?? 'clear';
}

/**
 * First non-null reset key across flows. When this changes the player drops the
 * active runthrough — e.g. the workflow editor switching to a different variant.
 */
export function prototypeRunthroughGetFlowResetKey(flows, location) {
  const candidates = flows ?? [];
  for (let index = 0; index < candidates.length; index += 1) {
    const flow = candidates[index];
    const key = flow.getResetKey?.(location);
    if (key != null) return `${flow.id}:${key}`;
  }
  return null;
}

/** Extra selectors a flow wants searched before the literal target attribute. */
export function prototypeRunthroughGetFlowCursorSelectors(flows, targetId) {
  const selectors = [];
  (flows ?? []).forEach((flow) => {
    const extra = flow.resolveCursorSelectors?.(targetId);
    if (extra?.length) selectors.push(...extra);
  });
  return selectors;
}

/**
 * A story to show while no runthrough is playing. A flow opts in with
 * `resolveIdleScenario(location)` — for example the finished screen of a study
 * whose card was opened but not started.
 */
export function prototypeRunthroughResolveIdleScenario(flows, location) {
  const candidates = flows ?? [];
  for (let index = 0; index < candidates.length; index += 1) {
    const scenario = candidates[index].resolveIdleScenario?.(location) ?? null;
    if (scenario) return scenario;
  }
  return null;
}
