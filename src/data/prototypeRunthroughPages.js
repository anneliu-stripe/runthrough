/**
 * Page-story helpers for runthroughs that start on one screen and click into others.
 * Same-page stories (workflow editor) leave startPath / navigateTo unset.
 */

/** Splits `navigateTo` / `startPath` values that may include a query string. */
export function prototypeRunthroughParseTarget(target) {
  if (!target) return { pathname: null, extraParams: new URLSearchParams() };
  const queryIndex = target.indexOf('?');
  if (queryIndex === -1) {
    return { pathname: target, extraParams: new URLSearchParams() };
  }
  return {
    pathname: target.slice(0, queryIndex),
    extraParams: new URLSearchParams(target.slice(queryIndex + 1)),
  };
}

export function prototypeRunthroughPathnameFromTarget(target) {
  return prototypeRunthroughParseTarget(target).pathname;
}

export function prototypeRunthroughBuildUrl(pathname, scenarioId) {
  const resolvedPathname = prototypeRunthroughPathnameFromTarget(pathname);
  if (!resolvedPathname) return null;

  const params = new URLSearchParams(
    typeof window !== 'undefined' ? window.location.search : '',
  );
  if (scenarioId) params.set('runthrough', scenarioId);
  params.delete('step');
  const search = params.toString();
  return search ? `${resolvedPathname}?${search}` : resolvedPathname;
}

export function prototypeRunthroughPathMatches(pathname, declaredPath) {
  const declaredPathname = prototypeRunthroughPathnameFromTarget(declaredPath);
  if (!pathname || !declaredPathname) return false;
  return pathname === declaredPathname || pathname.startsWith(`${declaredPathname}/`);
}

export function prototypeRunthroughCollectPaths(scenario) {
  const paths = [];
  const candidates = [
    scenario?.startPath,
    ...(scenario?.beats ?? []).map((beat) => beat.navigateTo),
    scenario?.completedCheckpoint?.pathname,
  ];
  candidates.forEach((path) => {
    const pathname = prototypeRunthroughPathnameFromTarget(path);
    if (pathname && !paths.includes(pathname)) paths.push(pathname);
  });
  return paths;
}

/** True when a checkpoint has editor/view state beyond the route. */
export function prototypeRunthroughCheckpointNeedsController(checkpoint) {
  if (!checkpoint) return false;
  return Object.keys(checkpoint).some((key) => key !== 'pathname');
}

export function prototypeRunthroughScenarioCoversPath(scenario, pathname) {
  return prototypeRunthroughCollectPaths(scenario).some((path) => (
    prototypeRunthroughPathMatches(pathname, path)
  ));
}

/** Path the UI should be on before beat `beatIndex` runs (before that beat's click). */
export function prototypeRunthroughGetPathnameForBeat(scenario, beatIndex) {
  let pathname = scenario?.startPath ?? null;
  const beats = scenario?.beats ?? [];
  const lastIndex = Math.max(0, beatIndex);

  for (let index = 0; index < lastIndex; index += 1) {
    if (beats[index]?.navigateTo) pathname = beats[index].navigateTo;
  }

  return pathname;
}

export function prototypeRunthroughGetCompletedPathname(scenario) {
  if (scenario?.completedCheckpoint?.pathname) return scenario.completedCheckpoint.pathname;

  const beats = scenario?.beats ?? [];
  for (let index = beats.length - 1; index >= 0; index -= 1) {
    if (beats[index]?.navigateTo) return beats[index].navigateTo;
  }

  return scenario?.startPath ?? null;
}

/**
 * Multi-page stories restore on the starting screen so the timeline is visible
 * where the first action is. Same-page stories restore at the completed state.
 */
export function prototypeRunthroughShouldRestoreAtStart(scenario) {
  if (scenario?.restoreAt === 'end') return false;
  if (scenario?.restoreAt === 'start') return true;
  return Boolean(
    scenario?.startPath
    || scenario?.beats?.some((beat) => beat.navigateTo),
  );
}

/**
 * Fills in pathname checkpoints and completedCheckpoint from startPath + navigateTo.
 * Page-only stories do not need a view controller — the player navigates itself.
 */
export function prototypeRunthroughBuildPageScenario({
  id,
  title,
  startPath,
  beats,
  controllerKey = null,
  restoreAt = 'start',
} = {}) {
  const scenarioBeats = beats ?? [];
  const draft = { startPath, beats: scenarioBeats };
  const checkpoints = scenarioBeats.map((_, index) => ({
    pathname: prototypeRunthroughGetPathnameForBeat(draft, index),
  }));

  return {
    id,
    title,
    startPath,
    restoreAt,
    beats: scenarioBeats,
    checkpoints,
    completedCheckpoint: {
      pathname: prototypeRunthroughGetCompletedPathname(draft),
    },
    ...(controllerKey ? { controllerKey } : {}),
  };
}
