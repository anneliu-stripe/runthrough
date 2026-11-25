import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  prototypeRunthroughBuildPathWithFlows,
  prototypeRunthroughBuildStartPathWithFlows,
  prototypeRunthroughCacheScenario,
  prototypeRunthroughGetFlowCursorSelectors,
  prototypeRunthroughGetFlowResetKey,
  prototypeRunthroughGetMismatchBehavior,
  prototypeRunthroughRefreshWithFlows,
  prototypeRunthroughResolveWithFlows,
  prototypeRunthroughScenarioMatchesFlowLocation,
} from '../data/prototypeRunthroughFlows.js';
import {
  prototypeRunthroughCheckpointNeedsController,
  prototypeRunthroughGetCompletedPathname,
  prototypeRunthroughGetPathnameForBeat,
  prototypeRunthroughParseTarget,
  prototypeRunthroughShouldRestoreAtStart,
} from '../data/prototypeRunthroughPages.js';
import {
  PROTOTYPE_RUNTHROUGH_PLAY_PARAM,
  prototypeRunthroughGetKeypointBeatIndices,
  prototypeRunthroughGetStateStepBeatIndices,
} from '../data/prototypeRunthroughBeats.js';

const PROTOTYPE_RUNTHROUGH_URL_PARAM_STEP = 'step';

/** A story to show while no runthrough is playing. */
function prototypeRunthroughResolveIdleScenario(flows, location) {
  const candidates = flows ?? [];
  for (let index = 0; index < candidates.length; index += 1) {
    const scenario = candidates[index].resolveIdleScenario?.(location) ?? null;
    if (scenario) return scenario;
  }
  return null;
}

/** Reads the 1-based `step` param and clamps it to a valid beat index. */
function prototypeRunthroughGetStepIndexFromParams(params, scenario) {
  const raw = params.get(PROTOTYPE_RUNTHROUGH_URL_PARAM_STEP);
  if (!raw) return null;

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return null;

  const lastIndex = Math.max(0, (scenario?.beats?.length ?? 1) - 1);
  return Math.max(0, Math.min(parsed - 1, lastIndex));
}

function prototypeRunthroughDeleteScenarioParams(params) {
  params.delete('runthrough');
  params.delete(PROTOTYPE_RUNTHROUGH_URL_PARAM_STEP);
}

/** Latest key point at or before this beat. Pauses settle here instead of mid-gesture. */
function prototypeRunthroughPauseKeypointIndex(beats, beatIndex) {
  const keypoints = prototypeRunthroughGetKeypointBeatIndices(beats);
  for (let index = keypoints.length - 1; index >= 0; index -= 1) {
    if (keypoints[index] <= beatIndex) return keypoints[index];
  }
  return beatIndex;
}

/** Next key point to play up to. Stories without key points fall back to the next state step. */
function prototypeRunthroughNextPauseIndex(beats, beatIndex) {
  const keypoints = prototypeRunthroughGetKeypointBeatIndices(beats);
  if (keypoints.length > 0) {
    return keypoints.find((index) => index > beatIndex) ?? null;
  }
  const stateSteps = prototypeRunthroughGetStateStepBeatIndices(beats);
  if (stateSteps.length > 0) {
    return stateSteps.find((index) => index > beatIndex) ?? null;
  }
  const nextIndex = beatIndex + 1;
  return nextIndex < (beats?.length ?? 0) ? nextIndex : null;
}

const PrototypeRunthroughContext = createContext(null);
/** Isolated so the 50ms progress ticker does not rerender scenario consumers. */
const PrototypeRunthroughPlaybackProgressContext = createContext(0);
/** Isolated so cursor travel does not rerender the page under the pointer. */
const PrototypeRunthroughCursorStateContext = createContext({
  visible: false,
  x: 0,
  y: 0,
  clicking: false,
  entering: false,
  enterPressed: false,
  tabbing: false,
  tabPressed: false,
});

export const PROTOTYPE_RUNTHROUGH_PLAYBACK_SPEED_OPTIONS = [
  { value: 0.5, label: '0.5×' },
  { value: 0.75, label: '0.75×' },
  { value: 1, label: '1×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2×' },
];

const PROTOTYPE_RUNTHROUGH_DEFAULT_PLAYBACK_SPEED = 1;

/** Matches the `transform` transition on the fake cursor so travel finishes before the press. */
const PROTOTYPE_RUNTHROUGH_CURSOR_TRAVEL_MS = 450;
/** Hover beat before the press, so a viewer sees the cursor settle on the target first. */
const PROTOTYPE_RUNTHROUGH_CURSOR_HOVER_MS = 700;
/** Long enough for the press and ripple to read before the page changes. */
const PROTOTYPE_RUNTHROUGH_CURSOR_CLICK_MS = 520;
/** How long the Enter key sits before it presses, so the key can be read. */
const PROTOTYPE_RUNTHROUGH_ENTER_HOLD_MS = 280;
const PROTOTYPE_RUNTHROUGH_ENTER_PRESS_MS = 160;
/** Space between the last glyph and the Enter key. */
const PROTOTYPE_RUNTHROUGH_ENTER_TEXT_GAP_PX = 2;

function prototypeRunthroughScaleDelayMs(ms, playbackSpeed) {
  const speed = playbackSpeed > 0 ? playbackSpeed : 1;
  return Math.max(0, ms / speed);
}

function prototypeRunthroughGetBeatDuration(beat) {
  return beat?.durationMs ?? 800;
}

/** A different story id, or the same id with a different beat list. */
function prototypeRunthroughScenarioStoryChanged(current, next) {
  if (!current || !next) return false;
  if (current.id !== next.id) return true;
  const currentBeatIds = (current.beats ?? []).map((beat) => beat.id).join('|');
  const nextBeatIds = (next.beats ?? []).map((beat) => beat.id).join('|');
  return currentBeatIds !== nextBeatIds;
}

function prototypeRunthroughGetScenarioDuration(scenario) {
  if (!scenario?.beats?.length) return 0;
  return scenario.beats.reduce((sum, beat) => sum + prototypeRunthroughGetBeatDuration(beat), 0);
}

function prototypeRunthroughGetProgressForBeatIndex(scenario, index) {
  if (!scenario?.beats?.length) return 0;
  const totalDuration = prototypeRunthroughGetScenarioDuration(scenario);
  if (totalDuration <= 0) return 0;
  const completedDuration = scenario.beats
    .slice(0, index)
    .reduce((sum, beat) => sum + prototypeRunthroughGetBeatDuration(beat), 0);
  return Math.min(1, completedDuration / totalDuration);
}

function prototypeRunthroughGetBeatIndexForProgress(scenario, progress) {
  if (!scenario?.beats?.length) return 0;
  const totalDuration = prototypeRunthroughGetScenarioDuration(scenario);
  const targetMs = Math.max(0, Math.min(1, progress)) * totalDuration;
  let accumulated = 0;

  for (let index = 0; index < scenario.beats.length; index += 1) {
    const beatDuration = prototypeRunthroughGetBeatDuration(scenario.beats[index]);
    if (accumulated + beatDuration > targetMs) return index;
    accumulated += beatDuration;
  }

  return Math.max(0, scenario.beats.length - 1);
}

function prototypeRunthroughWait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function prototypeRunthroughNavigatePreserving(navigateRef, locationRef, target) {
  const { pathname, extraParams } = prototypeRunthroughParseTarget(target);
  if (!pathname) return;

  const params = new URLSearchParams(locationRef.current.search);
  extraParams.forEach((value, key) => {
    params.set(key, value);
  });

  const currentParams = new URLSearchParams(locationRef.current.search);
  const extraAlreadyApplied = Array.from(extraParams.entries()).every(
    ([key, value]) => currentParams.get(key) === value,
  );
  if (locationRef.current.pathname === pathname && extraAlreadyApplied) return;

  const search = params.toString();
  const nextSearch = search ? `?${search}` : '';
  // Publish the URL before the router re-renders so a seek in the same turn
  // does not navigate again with the previous page's search.
  locationRef.current = {
    ...locationRef.current,
    pathname,
    search: nextSearch,
  };
  navigateRef.current({
    pathname,
    search: nextSearch,
  }, { replace: true });

  await prototypeRunthroughWait(400);
}

function prototypeRunthroughGetTargetElement(targetId, flows) {
  if (!targetId) return null;

  const flowSelectors = prototypeRunthroughGetFlowCursorSelectors(flows, targetId);
  const elements = [
    ...flowSelectors.flatMap((selector) => Array.from(document.querySelectorAll(selector))),
    ...Array.from(document.querySelectorAll(`[data-runthrough-target="${targetId}"]`)),
  ];

  if (elements.length === 0) return null;

  const visibleElements = elements.filter((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
  return visibleElements[visibleElements.length - 1] ?? elements[elements.length - 1];
}

/** Left edge and vertical center of a target — where its text starts. */
function prototypeRunthroughGetTargetTextStart(targetId) {
  if (!targetId) return null;
  const elements = document.querySelectorAll(`[data-runthrough-target="${targetId}"]`);
  const element = elements[elements.length - 1];
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  if (rect.height <= 0 && rect.width <= 0) return null;
  return {
    x: rect.left,
    y: rect.top + (rect.height > 0 ? rect.height / 2 : 8),
  };
}

function prototypeRunthroughGetTargetCenter(targetId, flows) {
  const element = prototypeRunthroughGetTargetElement(targetId, flows);
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

function prototypeRunthroughIsFilledTextFieldElement(element) {
  if (!element) return false;
  const tag = element.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
  if (tag === 'INPUT') {
    const inputType = (element.getAttribute('type') || 'text').toLowerCase();
    if (inputType !== 'text' && inputType !== 'search' && inputType !== 'email' && inputType !== 'url') {
      return false;
    }
  }
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  return (element.value ?? '').trim().length > 0;
}

/**
 * Enter in a field that already has text is a keystroke. A pointer press there
 * lands on the words, so those beats show an Enter key instead.
 */
function prototypeRunthroughTargetIsFilledTextField(targetId, flows) {
  return prototypeRunthroughIsFilledTextFieldElement(
    prototypeRunthroughGetTargetElement(targetId, flows),
  );
}

/** The input itself, or the input inside a runthrough target wrapper. */
function prototypeRunthroughFilledTextFieldFromElement(element) {
  if (!element) return null;
  if (prototypeRunthroughIsFilledTextFieldElement(element)) return element;
  const nested = element.querySelector?.('textarea, input');
  if (nested && prototypeRunthroughIsFilledTextFieldElement(nested)) return nested;
  return null;
}

/** Ghost completion is still on screen, so Tab has not written it into the field yet. */
function prototypeRunthroughInlineSuggestionPending() {
  const markers = document.querySelectorAll('[data-runthrough-target$="-suggestion-start"]');
  for (let index = 0; index < markers.length; index += 1) {
    const rect = markers[index].getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) return true;
  }
  return false;
}

function prototypeRunthroughFindFilledRunthroughTextField() {
  const elements = document.querySelectorAll('[data-runthrough-target]');
  let found = null;
  elements.forEach((element) => {
    if (prototypeRunthroughIsFilledTextFieldElement(element)) found = element;
  });
  return found;
}

function prototypeRunthroughBeatIsEnterKey(beat) {
  if (!beat) return false;
  const id = beat.id ?? '';
  const label = beat.label ?? '';
  return id.startsWith('submit')
    || id === 'invoke-claude'
    || id === 'send-followup'
    || /enter/i.test(label);
}

/** The field this beat submits with Enter, or null when the beat is a pointer click. */
function prototypeRunthroughResolveEnterField(beat, previousBeat, flows) {
  if (!beat || beat.skipEnter) return null;
  // Tab accepts the ghost text and writes it into the input. Enter waits
  // until that input is filled and the ghost is gone.
  if (beat.tab || prototypeRunthroughInlineSuggestionPending()) return null;
  if (beat.cursorTarget && prototypeRunthroughBeatIsEnterKey(beat) && !beat.click) {
    return prototypeRunthroughFilledTextFieldFromElement(
      prototypeRunthroughGetTargetElement(beat.cursorTarget, flows),
    );
  }
  if (beat.click && beat.cursorTarget) {
    if (!prototypeRunthroughTargetIsFilledTextField(beat.cursorTarget, flows)) return null;
    return prototypeRunthroughGetTargetElement(beat.cursorTarget, flows);
  }
  const followsTyping = Boolean(previousBeat?.hideCursor && !previousBeat?.click);
  if (!followsTyping && !prototypeRunthroughBeatIsEnterKey(beat)) return null;
  return prototypeRunthroughFindFilledRunthroughTextField();
}

const PROTOTYPE_RUNTHROUGH_ENTER_MIRROR_STYLE_PROPS = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'fontVariant',
  'letterSpacing',
  'wordSpacing',
  'lineHeight',
  'textTransform',
  'textIndent',
  'textAlign',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
];

/** Caret coordinates immediately after the last letter, including wrapped lines. */
function prototypeRunthroughGetEnterAffordancePoint(element) {
  const isTextArea = element.tagName === 'TEXTAREA';
  if (isTextArea) element.scrollTop = element.scrollHeight;
  else element.scrollLeft = element.scrollWidth;

  const style = window.getComputedStyle(element);
  const mirror = document.createElement('div');
  mirror.setAttribute('aria-hidden', 'true');
  const mirrorStyle = mirror.style;
  mirrorStyle.position = 'fixed';
  mirrorStyle.left = '0';
  mirrorStyle.top = '0';
  mirrorStyle.visibility = 'hidden';
  mirrorStyle.pointerEvents = 'none';
  mirrorStyle.boxSizing = 'border-box';
  mirrorStyle.whiteSpace = isTextArea ? 'pre-wrap' : 'pre';
  mirrorStyle.overflowWrap = 'anywhere';
  mirrorStyle.width = isTextArea ? `${element.clientWidth}px` : 'max-content';
  PROTOTYPE_RUNTHROUGH_ENTER_MIRROR_STYLE_PROPS.forEach((property) => {
    mirrorStyle[property] = style[property];
  });

  const caret = document.createElement('span');
  caret.textContent = '\u200b';
  mirror.append(document.createTextNode(element.value ?? ''), caret);
  document.body.appendChild(mirror);
  const mirrorRect = mirror.getBoundingClientRect();
  const caretRect = caret.getBoundingClientRect();
  mirror.remove();

  const elementRect = element.getBoundingClientRect();
  const borderLeft = parseFloat(style.borderLeftWidth) || 0;
  const borderTop = parseFloat(style.borderTopWidth) || 0;
  return {
    x: elementRect.left
      + borderLeft
      + (caretRect.left - mirrorRect.left)
      - element.scrollLeft
      + PROTOTYPE_RUNTHROUGH_ENTER_TEXT_GAP_PX,
    y: elementRect.top
      + borderTop
      + (caretRect.top - mirrorRect.top)
      + (caretRect.height / 2)
      - element.scrollTop,
  };
}

export function PrototypeRunthroughProvider({ children, flows = [] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const navigateRef = useRef(navigate);
  const controllersRef = useRef(new Map());
  const playbackTokenRef = useRef(0);
  // Set while playback should pause on arrival at this beat, after the steps before it play.
  const playUntilBeatIndexRef = useRef(null);
  const statusRef = useRef('idle');
  const scenarioRef = useRef(null);
  const playbackSpeedRef = useRef(PROTOTYPE_RUNTHROUGH_DEFAULT_PLAYBACK_SPEED);
  const beatIndexRef = useRef(0);
  const locationRef = useRef(location);
  const flowsRef = useRef(flows);

  navigateRef.current = navigate;

  const [scenarioId, setScenarioId] = useState(null);
  const [scenario, setScenario] = useState(null);
  const [beatIndex, setBeatIndex] = useState(0);
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(PROTOTYPE_RUNTHROUGH_DEFAULT_PLAYBACK_SPEED);
  const [status, setStatus] = useState('idle');
  const [cursor, setCursor] = useState({
    visible: false,
    x: 0,
    y: 0,
    clicking: false,
    entering: false,
    enterPressed: false,
    tabbing: false,
    tabPressed: false,
  });
  // Bumped on every controller register/unregister so playback re-runs once the
  // page owning the active scenario has mounted.
  const [controllerVersion, setControllerVersion] = useState(0);

  const currentBeat = scenario?.beats[beatIndex] ?? null;
  const isActive = Boolean(scenario && status !== 'idle');
  const currentBeatNeedsController = Boolean(
    currentBeat?.action
    || prototypeRunthroughCheckpointNeedsController(scenario?.checkpoints?.[beatIndex]),
  );
  // Page-only beats must not restart when a later screen's controller mounts.
  // That re-applies the pre-click pathname and loops (e.g. Edit workflow ↔ editor).
  const controllerWaitVersion = currentBeatNeedsController ? controllerVersion : 0;

  statusRef.current = status;
  scenarioRef.current = scenario;
  playbackSpeedRef.current = playbackSpeed;
  beatIndexRef.current = beatIndex;
  locationRef.current = location;
  flowsRef.current = flows;

  const applyCheckpointToController = useCallback(async (
    resolvedScenario,
    checkpoint,
    beatIndex = null,
    options = undefined,
  ) => {
    if (!resolvedScenario) return;

    const token = playbackTokenRef.current;
    const pathname = checkpoint?.pathname
      ?? (beatIndex != null
        ? prototypeRunthroughGetPathnameForBeat(resolvedScenario, beatIndex)
        : prototypeRunthroughGetCompletedPathname(resolvedScenario));

    if (pathname) {
      await prototypeRunthroughNavigatePreserving(navigateRef, locationRef, pathname);
    }

    // A seek or a newer beat may have started during the route change.
    if (playbackTokenRef.current !== token) return;

    const controllerKey = resolvedScenario.controllerKey;
    if (!controllerKey || !prototypeRunthroughCheckpointNeedsController(checkpoint)) return;

    // The page owning the controller may still be mounting on a cold deep link.
    let attempts = 0;
    while (!controllersRef.current.get(controllerKey) && attempts < 20) {
      await prototypeRunthroughWait(100);
      attempts += 1;
    }

    if (playbackTokenRef.current !== token) return;

    const controller = controllersRef.current.get(controllerKey);
    if (!controller?.applyCheckpoint || !checkpoint) return;

    await controller.applyCheckpoint(checkpoint, options);
  }, []);

  const applyEndCheckpointToController = useCallback(async (resolvedScenario) => {
    if (!resolvedScenario) return;

    const lastIndex = Math.max(0, resolvedScenario.beats.length - 1);
    const checkpoint = resolvedScenario.completedCheckpoint
      ?? resolvedScenario.checkpoints?.[lastIndex];

    await applyCheckpointToController(resolvedScenario, checkpoint, null, { restore: true });
  }, [applyCheckpointToController]);

  const suppressAutoplayRef = useRef(false);
  const suppressAutoplayScenarioRef = useRef(null);
  const idleScopeKeyRef = useRef(null);

  const clearRunthroughState = useCallback(() => {
    suppressAutoplayRef.current = false;
    suppressAutoplayScenarioRef.current = null;
    playUntilBeatIndexRef.current = null;
    playbackTokenRef.current += 1;
    setStatus('idle');
    setScenarioId(null);
    setScenario(null);
    setBeatIndex(0);
    setPlaybackProgress(0);
    setCursor({ visible: false, x: 0, y: 0, clicking: false });
  }, []);

  const adoptScenario = useCallback((resolvedScenario) => {
    if (!resolvedScenario) return null;
    prototypeRunthroughCacheScenario(resolvedScenario);
    setScenarioId(resolvedScenario.id);
    // Keep the resolved object in state so re-selecting the same runthrough after
    // data edits still refreshes completedCheckpoint (id-only state would bail out).
    setScenario(resolvedScenario);
    return resolvedScenario;
  }, []);

  /**
   * Views call this from an effect to expose their checkpoint applier. Passing
   * `null` unregisters. Any flow can participate by choosing its own key.
   */
  const registerRunthroughController = useCallback((controllerKey, controller) => {
    const hadController = controllersRef.current.has(controllerKey);

    if (controller) {
      controllersRef.current.set(controllerKey, controller);
      if (!hadController) {
        setControllerVersion((current) => current + 1);
      }
    } else {
      controllersRef.current.delete(controllerKey);
    }

    const currentLocation = locationRef.current;
    const params = new URLSearchParams(currentLocation.search);
    const runthroughParam = params.get('runthrough');
    if (
      controller?.applyCheckpoint
      && !runthroughParam
      && statusRef.current === 'idle'
    ) {
      const idleScenario = prototypeRunthroughResolveIdleScenario(
        flowsRef.current,
        currentLocation,
      );
      if (idleScenario?.controllerKey === controllerKey) {
        applyEndCheckpointToController(idleScenario);
      }
    }

    if (!controller?.applyCheckpoint || statusRef.current !== 'completed') return;
    if (!runthroughParam) return;

    // Re-resolve from the URL so a stale scenarioRef can't re-apply an old
    // completedCheckpoint (e.g. a single retrieve) after navigation.
    const resolved = prototypeRunthroughResolveWithFlows(flowsRef.current, runthroughParam)
      ?? scenarioRef.current;
    if (!resolved || resolved.controllerKey !== controllerKey) return;
    if (!prototypeRunthroughScenarioMatchesFlowLocation(flowsRef.current, resolved, currentLocation)) return;

    adoptScenario(resolved);
    applyEndCheckpointToController(resolved);
  }, [adoptScenario, applyEndCheckpointToController]);

  const animateCursorTo = useCallback(async (targetId, click = false) => {
    const speed = playbackSpeedRef.current;
    let position = prototypeRunthroughGetTargetCenter(targetId, flowsRef.current);
    let attempts = 0;
    while (!position && attempts < 10) {
      await prototypeRunthroughWait(prototypeRunthroughScaleDelayMs(150, speed));
      position = prototypeRunthroughGetTargetCenter(targetId, flowsRef.current);
      attempts += 1;
    }

    if (!position) return;

    setCursor((current) => ({
      ...current,
      visible: true,
      x: position.x,
      y: position.y,
      clicking: false,
      entering: false,
      enterPressed: false,
      tabbing: false,
      tabPressed: false,
    }));

    await prototypeRunthroughWait(
      prototypeRunthroughScaleDelayMs(PROTOTYPE_RUNTHROUGH_CURSOR_TRAVEL_MS, speed),
    );

    if (click) {
      await prototypeRunthroughWait(
        prototypeRunthroughScaleDelayMs(PROTOTYPE_RUNTHROUGH_CURSOR_HOVER_MS, speed),
      );
      const element = prototypeRunthroughGetTargetElement(targetId, flowsRef.current);
      element?.setAttribute('data-runthrough-pressing', 'true');
      setCursor((current) => ({ ...current, clicking: true }));
      try {
        await prototypeRunthroughWait(
          prototypeRunthroughScaleDelayMs(PROTOTYPE_RUNTHROUGH_CURSOR_CLICK_MS, speed),
        );
      } finally {
        element?.removeAttribute('data-runthrough-pressing');
        setCursor((current) => ({ ...current, clicking: false }));
      }
    }
  }, []);

  const animateEnterAffordance = useCallback(async (element) => {
    const speed = playbackSpeedRef.current;
    const point = prototypeRunthroughGetEnterAffordancePoint(element);
    setCursor({
      visible: true,
      x: point.x,
      y: point.y,
      clicking: false,
      entering: true,
      enterPressed: false,
      tabbing: false,
      tabPressed: false,
    });
    await prototypeRunthroughWait(
      prototypeRunthroughScaleDelayMs(PROTOTYPE_RUNTHROUGH_ENTER_HOLD_MS, speed),
    );
    setCursor((current) => ({ ...current, enterPressed: true }));
    await prototypeRunthroughWait(
      prototypeRunthroughScaleDelayMs(PROTOTYPE_RUNTHROUGH_ENTER_PRESS_MS, speed),
    );
    setCursor((current) => ({
      ...current,
      visible: false,
      entering: false,
      enterPressed: false,
    }));
  }, []);

  const animateTabAffordance = useCallback(async (targetId) => {
    const speed = playbackSpeedRef.current;
    let point = prototypeRunthroughGetTargetTextStart(targetId);
    let attempts = 0;
    while (!point && attempts < 10) {
      await prototypeRunthroughWait(prototypeRunthroughScaleDelayMs(150, speed));
      point = prototypeRunthroughGetTargetTextStart(targetId);
      attempts += 1;
    }
    if (!point) return;

    setCursor({
      visible: true,
      x: point.x,
      y: point.y,
      clicking: false,
      entering: false,
      enterPressed: false,
      tabbing: true,
      tabPressed: false,
    });
    await prototypeRunthroughWait(
      prototypeRunthroughScaleDelayMs(PROTOTYPE_RUNTHROUGH_ENTER_HOLD_MS, speed),
    );
    setCursor((current) => ({ ...current, tabPressed: true }));
    await prototypeRunthroughWait(
      prototypeRunthroughScaleDelayMs(PROTOTYPE_RUNTHROUGH_ENTER_PRESS_MS, speed),
    );
    setCursor((current) => ({
      ...current,
      visible: false,
      tabbing: false,
      tabPressed: false,
    }));
  }, []);

  const stop = useCallback(() => {
    clearRunthroughState();

    const params = new URLSearchParams(location.search);
    if (!params.has('runthrough')) return;

    prototypeRunthroughDeleteScenarioParams(params);
    const search = params.toString();
    navigate({
      pathname: location.pathname,
      search: search ? `?${search}` : '',
    }, { replace: true });
  }, [clearRunthroughState, navigate, location.pathname, location.search]);

  /** Keeps `?step=` in sync so the address bar is a shareable link to the paused step. */
  const syncStepParamToUrl = useCallback((stepIndex, pathnameOverride = null) => {
    const currentLocation = locationRef.current;
    const params = new URLSearchParams(currentLocation.search);
    if (!params.has('runthrough')) return;

    if (suppressAutoplayRef.current) {
      params.delete(PROTOTYPE_RUNTHROUGH_PLAY_PARAM);
    }

    if (stepIndex == null) {
      if (!params.has(PROTOTYPE_RUNTHROUGH_URL_PARAM_STEP)) return;
      params.delete(PROTOTYPE_RUNTHROUGH_URL_PARAM_STEP);
    } else {
      params.set(PROTOTYPE_RUNTHROUGH_URL_PARAM_STEP, String(stepIndex + 1));
    }

    const pathname = pathnameOverride || currentLocation.pathname;
    const search = params.toString();
    const nextSearch = search ? `?${search}` : '';
    const unchanged = currentLocation.pathname === pathname
      && currentLocation.search === nextSearch;
    locationRef.current = {
      ...currentLocation,
      pathname,
      search: nextSearch,
    };
    if (unchanged) return;

    navigate({
      pathname,
      search: nextSearch,
    }, { replace: true });
  }, [navigate]);

  const goToBeatState = useCallback((resolvedScenario, index) => {
    const lastIndex = Math.max(0, resolvedScenario.beats.length - 1);
    const clampedIndex = Math.max(0, Math.min(index, lastIndex));
    playbackTokenRef.current += 1;
    // Publish before the checkpoint navigates. A paused story with no step
    // otherwise restores at the opening beat.
    beatIndexRef.current = clampedIndex;
    statusRef.current = 'paused';
    setBeatIndex(clampedIndex);
    setPlaybackProgress(prototypeRunthroughGetProgressForBeatIndex(resolvedScenario, clampedIndex));
    setStatus('paused');
    setCursor({ visible: false, x: 0, y: 0, clicking: false });
    applyCheckpointToController(
      resolvedScenario,
      resolvedScenario.checkpoints?.[clampedIndex],
      clampedIndex,
      { restore: true },
    );
  }, [applyCheckpointToController]);

  const goToEndState = useCallback((resolvedScenario) => {
    const lastIndex = Math.max(0, resolvedScenario.beats.length - 1);
    setBeatIndex(lastIndex);
    setPlaybackProgress(1);
    setStatus('completed');
    setCursor({ visible: false, x: 0, y: 0, clicking: false });
    syncStepParamToUrl(null);
    applyEndCheckpointToController(resolvedScenario);
  }, [applyEndCheckpointToController, syncStepParamToUrl]);

  const startScenario = useCallback((id, options = {}) => {
    const resolvedScenario = prototypeRunthroughResolveWithFlows(flowsRef.current, id, {
      ...options,
      start: true,
    });

    if (!resolvedScenario) return;

    playbackTokenRef.current += 1;
    adoptScenario(resolvedScenario);
    if (prototypeRunthroughShouldRestoreAtStart(resolvedScenario)) {
      goToBeatState(resolvedScenario, 0);
    } else {
      goToEndState(resolvedScenario);
    }

    const path = prototypeRunthroughBuildPathWithFlows(
      flowsRef.current,
      resolvedScenario,
      options,
    );
    if (path) navigate(path);
  }, [adoptScenario, goToBeatState, goToEndState, navigate]);

  const play = useCallback(() => {
    if (!scenario) return;
    playUntilBeatIndexRef.current = null;
    // Set this before clearing `?step=`. Otherwise the location effect still
    // sees a paused story with no step and rewinds to the opening beat.
    statusRef.current = 'playing';
    setStatus('playing');
    syncStepParamToUrl(null);
  }, [scenario, syncStepParamToUrl]);

  const playUntilNextStep = useCallback(() => {
    if (!scenario || statusRef.current === 'completed') return;
    const beats = scenario.beats ?? [];
    const nextIndex = prototypeRunthroughNextPauseIndex(beats, beatIndexRef.current);
    if (nextIndex == null || nextIndex >= beats.length) return;

    playUntilBeatIndexRef.current = nextIndex;
    // Set this before clearing `?step=`. Otherwise the location effect still
    // sees a paused story with no step and rewinds to the opening beat.
    statusRef.current = 'playing';
    setStatus('playing');
    syncStepParamToUrl(null);
  }, [scenario, syncStepParamToUrl]);

  const pause = useCallback(() => {
    const pausedScenario = scenarioRef.current;
    if (!pausedScenario) return;

    // A click can be ahead of its checkpoint. Land on the last key point so the
    // screen matches a stable beat, and drop autoplay so the pause stays.
    const pauseIndex = prototypeRunthroughPauseKeypointIndex(
      pausedScenario.beats,
      beatIndexRef.current,
    );
    const checkpoint = pausedScenario.checkpoints?.[pauseIndex];
    const pathname = checkpoint?.pathname
      ?? prototypeRunthroughGetPathnameForBeat(pausedScenario, pauseIndex);

    playUntilBeatIndexRef.current = null;
    suppressAutoplayRef.current = true;
    playbackTokenRef.current += 1;
    beatIndexRef.current = pauseIndex;
    statusRef.current = 'paused';
    setBeatIndex(pauseIndex);
    setPlaybackProgress(prototypeRunthroughGetProgressForBeatIndex(pausedScenario, pauseIndex));
    setStatus('paused');
    setCursor({ visible: false, x: 0, y: 0, clicking: false });
    syncStepParamToUrl(pauseIndex, pathname);
    applyCheckpointToController(pausedScenario, checkpoint, pauseIndex, { restore: true });
  }, [applyCheckpointToController, syncStepParamToUrl]);

  const restart = useCallback(() => {
    if (!scenarioId || !scenario) return;
    const refreshed = prototypeRunthroughResolveWithFlows(flowsRef.current, scenario.id)
      ?? scenario;
    playUntilBeatIndexRef.current = null;
    playbackTokenRef.current += 1;
    adoptScenario(refreshed);
    setBeatIndex(0);
    setPlaybackProgress(0);
    setStatus('playing');
    statusRef.current = 'playing';
    setCursor({ visible: false, x: 0, y: 0, clicking: false });

    const path = prototypeRunthroughBuildStartPathWithFlows(flowsRef.current, refreshed);
    if (path) navigate(path);
  }, [adoptScenario, navigate, scenario, scenarioId]);

  const refreshActiveScenario = useCallback((options = {}) => {
    const current = scenarioRef.current;
    if (!current) return null;

    const refreshed = prototypeRunthroughRefreshWithFlows(flowsRef.current, current, options);
    if (!refreshed) return null;

    playbackTokenRef.current += 1;
    adoptScenario(refreshed);
    goToEndState(refreshed);
    return refreshed;
  }, [adoptScenario, goToEndState]);

  const seekToBeat = useCallback(async (index) => {
    if (!scenario) return;
    const clampedIndex = Math.max(0, Math.min(index, scenario.beats.length - 1));
    if (scenario.blockSeek && clampedIndex !== beatIndexRef.current) return;
    const checkpoint = scenario.checkpoints?.[clampedIndex];
    const pathname = checkpoint?.pathname
      ?? prototypeRunthroughGetPathnameForBeat(scenario, clampedIndex);
    playUntilBeatIndexRef.current = null;
    playbackTokenRef.current += 1;
    // Arrow and scrub seeks are manual. A `runthroughPlay=1` link must not
    // start playback again on the step the user just chose.
    suppressAutoplayRef.current = true;
    // Refs update before navigation. Otherwise the location effect still sees the
    // previous step and pulls the playhead forward again.
    beatIndexRef.current = clampedIndex;
    statusRef.current = 'paused';
    setBeatIndex(clampedIndex);
    setPlaybackProgress(prototypeRunthroughGetProgressForBeatIndex(scenario, clampedIndex));
    setStatus('paused');
    setCursor({ visible: false, x: 0, y: 0, clicking: false });
    syncStepParamToUrl(clampedIndex, pathname);
    await applyCheckpointToController(scenario, checkpoint, clampedIndex, { restore: true });
  }, [applyCheckpointToController, scenario, syncStepParamToUrl]);

  const seekToProgress = useCallback((progress) => {
    if (!scenario) return;
    const nextIndex = prototypeRunthroughGetBeatIndexForProgress(scenario, progress);
    seekToBeat(nextIndex);
  }, [scenario, seekToBeat]);

  const seekToEnd = useCallback(() => {
    if (!scenario) return;
    if (scenario.blockSeek && statusRef.current !== 'completed') return;
    playUntilBeatIndexRef.current = null;
    playbackTokenRef.current += 1;
    goToEndState(scenario);
  }, [goToEndState, scenario]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const runthroughParam = params.get('runthrough');

    if (!runthroughParam) {
      if (scenarioRef.current) clearRunthroughState();
      const idleScenario = prototypeRunthroughResolveIdleScenario(flowsRef.current, location);
      const idleKey = idleScenario?.id ?? null;
      if (idleKey && idleScopeKeyRef.current !== idleKey) {
        idleScopeKeyRef.current = idleKey;
        applyEndCheckpointToController(idleScenario);
      }
      if (!idleKey) idleScopeKeyRef.current = null;
      return;
    }

    idleScopeKeyRef.current = null;

    // Prefer a freshly resolved scenario over the registry cache.
    const resolved = prototypeRunthroughResolveWithFlows(flowsRef.current, runthroughParam);
    if (!resolved) return;

    if (!prototypeRunthroughScenarioMatchesFlowLocation(flowsRef.current, resolved, location)) {
      const behavior = prototypeRunthroughGetMismatchBehavior(flowsRef.current, resolved, location);
      if (behavior === 'keep') return;

      const home = prototypeRunthroughBuildStartPathWithFlows(flowsRef.current, resolved)
        ?? prototypeRunthroughBuildPathWithFlows(flowsRef.current, resolved);
      const homePathname = prototypeRunthroughParseTarget(home).pathname;
      const alreadyOnHome = Boolean(homePathname && location.pathname === homePathname);

      // A valid ?runthrough= on the wrong page should open the story, not drop
      // the param — otherwise the timeline never appears.
      if (home && !alreadyOnHome && behavior !== 'clear') {
        navigate(home, { replace: true });
        return;
      }

      clearRunthroughState();

      if (behavior === 'clear-params') {
        prototypeRunthroughDeleteScenarioParams(params);
        const search = params.toString();
        navigate({
          pathname: location.pathname,
          search: search ? `?${search}` : '',
        }, { replace: true });
      }
      return;
    }

    const storyChanged = prototypeRunthroughScenarioStoryChanged(scenarioRef.current, resolved);

    if (statusRef.current === 'playing' && !storyChanged) return;

    adoptScenario(resolved);

    const stepIndex = prototypeRunthroughGetStepIndexFromParams(params, resolved);

    if (stepIndex == null) {
      // Multi-page stories restore at beat 0; don't yank back there after playback
      // has already landed on the completed screen.
      if (prototypeRunthroughShouldRestoreAtStart(resolved)) {
        if (statusRef.current === 'completed' && !storyChanged) return;
        goToBeatState(resolved, 0);
        return;
      }

      goToEndState(resolved);
      return;
    }

    // Already parked on the linked step (e.g. our own `?step=` write) — don't re-apply.
    if (!storyChanged && statusRef.current === 'paused' && beatIndexRef.current === stepIndex) {
      return;
    }

    goToBeatState(resolved, stepIndex);
  }, [
    location,
    goToBeatState,
    goToEndState,
    adoptScenario,
    clearRunthroughState,
    navigate,
    applyEndCheckpointToController,
  ]);

  const runthroughAutoplayKeyRef = useRef('');

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get('runthrough');
    if (suppressAutoplayScenarioRef.current !== id) {
      suppressAutoplayScenarioRef.current = id;
      suppressAutoplayRef.current = false;
    }
    if (params.get(PROTOTYPE_RUNTHROUGH_PLAY_PARAM) !== '1') {
      runthroughAutoplayKeyRef.current = '';
      return;
    }
    if (suppressAutoplayRef.current) return;
    if (!id || scenario?.id !== id || status !== 'paused') return;
    const stepIndex = prototypeRunthroughGetStepIndexFromParams(params, scenario);
    if (stepIndex != null && beatIndex !== stepIndex) return;
    const key = `${id}:${stepIndex ?? 0}`;
    if (runthroughAutoplayKeyRef.current === key) return;
    // A story can park with content still animating into place (a suggestion
    // filling a field). `autoplayDelayMs` waits that out before play, so the
    // opening beat does not repeat the same words. Set `autoplayDelayStepIndex`
    // when only one restored step needs the wait. The launch is marked consumed
    // only once play starts, so a search update during the wait does not cancel it.
    const delayStep = scenario.autoplayDelayStepIndex;
    const delay = scenario.autoplayDelayMs
      && (delayStep == null || stepIndex === delayStep)
      ? scenario.autoplayDelayMs
      : 0;
    const timer = window.setTimeout(() => {
      if (runthroughAutoplayKeyRef.current === key) return;
      runthroughAutoplayKeyRef.current = key;
      play();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [beatIndex, location.key, location.search, play, scenario, status]);

  const prevResetKeyRef = useRef(null);

  useEffect(() => {
    const resetKey = prototypeRunthroughGetFlowResetKey(flowsRef.current, location);

    if (resetKey == null) {
      prevResetKeyRef.current = null;
      return;
    }

    const prevResetKey = prevResetKeyRef.current;
    prevResetKeyRef.current = resetKey;

    if (prevResetKey === null || prevResetKey === resetKey) return;

    clearRunthroughState();

    const params = new URLSearchParams(location.search);
    if (!params.has('runthrough')) return;

    prototypeRunthroughDeleteScenarioParams(params);
    const search = params.toString();
    navigate({
      pathname: location.pathname,
      search: search ? `?${search}` : '',
    }, { replace: true });
  }, [location, clearRunthroughState, navigate]);

  useEffect(() => {
    if (!scenario) return;
    if (status === 'completed') {
      setPlaybackProgress(1);
      return;
    }
    if (status === 'paused') {
      setPlaybackProgress(prototypeRunthroughGetProgressForBeatIndex(scenario, beatIndex));
    }
  }, [scenario, status, beatIndex]);

  useEffect(() => {
    if (status !== 'playing' || !scenario) return undefined;

    const totalDuration = prototypeRunthroughGetScenarioDuration(scenario);
    if (totalDuration <= 0) return undefined;

    const completedDuration = scenario.beats
      .slice(0, beatIndex)
      .reduce((sum, beat) => sum + prototypeRunthroughGetBeatDuration(beat), 0);
    const currentBeatDuration = prototypeRunthroughGetBeatDuration(scenario.beats[beatIndex]);
    const beatStartTime = Date.now();

    const interval = window.setInterval(() => {
      const speed = playbackSpeedRef.current;
      const elapsed = (Date.now() - beatStartTime) * speed;
      const progress = Math.min(
        1,
        (completedDuration + Math.min(elapsed, currentBeatDuration)) / totalDuration,
      );
      setPlaybackProgress(progress);
    }, 50);

    return () => {
      window.clearInterval(interval);
    };
  }, [status, scenario, beatIndex]);

  useEffect(() => {
    if (status !== 'playing' || !scenario || !currentBeat) return undefined;

    const token = playbackTokenRef.current + 1;
    playbackTokenRef.current = token;
    let cancelled = false;

    async function runBeat() {
      const speed = playbackSpeedRef.current;
      const controllerKey = scenario.controllerKey;
      const stopAtIndex = playUntilBeatIndexRef.current;

      if (stopAtIndex != null && beatIndex >= stopAtIndex) {
        playUntilBeatIndexRef.current = null;
        // Publish the pause before the checkpoint navigates. A story started
        // with ?runthroughPlay=1 would otherwise resume as soon as it stopped.
        suppressAutoplayRef.current = true;
        statusRef.current = 'paused';
        beatIndexRef.current = beatIndex;
        setCursor({ visible: false, x: 0, y: 0, clicking: false });
        setPlaybackProgress(prototypeRunthroughGetProgressForBeatIndex(scenario, beatIndex));
        setStatus('paused');
        syncStepParamToUrl(beatIndex);
        await applyCheckpointToController(scenario, scenario.checkpoints?.[beatIndex], beatIndex);
        return;
      }

      // A click that leaves the page has to land on this screen first. Waiting
      // for the next page's controller (it is not mounted yet) just delays the
      // press, and applying that checkpoint first removes the button.
      const clickLeavesPage = Boolean(
        currentBeat.click && currentBeat.cursorTarget && currentBeat.navigateTo,
      );

      if (controllerKey && currentBeatNeedsController && !clickLeavesPage) {
        let attempts = 0;
        while (!controllersRef.current.get(controllerKey) && attempts < 20) {
          await prototypeRunthroughWait(prototypeRunthroughScaleDelayMs(100, speed));
          attempts += 1;
        }
      }

      if (cancelled || playbackTokenRef.current !== token) return;

      // Enter in a field that already contains the typed words. Show the key
      // beside the caret, then continue. A pointer press would land on the text.
      // When this beat submits a suggestion, wait until Tab has filled the input.
      const previousBeat = beatIndex > 0 ? scenario.beats[beatIndex - 1] : null;
      let enterField = prototypeRunthroughResolveEnterField(
        currentBeat,
        previousBeat,
        flowsRef.current,
      );
      if (!enterField && !currentBeat.skipEnter && prototypeRunthroughBeatIsEnterKey(currentBeat) && !currentBeat.tab) {
        let attempts = 0;
        while (!enterField && attempts < 15) {
          await prototypeRunthroughWait(prototypeRunthroughScaleDelayMs(100, speed));
          enterField = prototypeRunthroughResolveEnterField(
            currentBeat,
            previousBeat,
            flowsRef.current,
          );
          attempts += 1;
        }
      }

      if (enterField) {
        await animateEnterAffordance(enterField);
        if (cancelled || playbackTokenRef.current !== token) return;
      }

      // Tab accepts the suggestion. The key sits on the first glyph, then the
      // checkpoint replaces the ghost text with the completed body.
      if (currentBeat.tab && currentBeat.cursorTarget) {
        await animateTabAffordance(currentBeat.cursorTarget);
        if (cancelled || playbackTokenRef.current !== token) return;
      }

      // The cursor otherwise stays parked wherever the last beat left it.
      if (currentBeat.hideCursor || enterField || currentBeat.tab) {
        setCursor({
          visible: false,
          x: 0,
          y: 0,
          clicking: false,
          entering: false,
          enterPressed: false,
          tabbing: false,
          tabPressed: false,
        });
      }

      // A click that opens a panel, or leaves the page, has to land before its
      // checkpoint applies — otherwise the button is already gone when the cursor
      // presses. A target that appears with the checkpoint (the chat input on a
      // cold deep link) still needs the checkpoint applied first.
      const clickBeforeCheckpoint = Boolean(
        !enterField
        && !currentBeat.tab
        && currentBeat.click
        && currentBeat.cursorTarget
        && (
          currentBeat.navigateTo
          || prototypeRunthroughGetTargetCenter(currentBeat.cursorTarget, flowsRef.current)
        ),
      );

      if (clickBeforeCheckpoint) {
        await animateCursorTo(currentBeat.cursorTarget, true);

        if (cancelled || playbackTokenRef.current !== token) return;

        await applyCheckpointToController(scenario, scenario.checkpoints?.[beatIndex], beatIndex);
      } else {
        await applyCheckpointToController(scenario, scenario.checkpoints?.[beatIndex], beatIndex);
        await prototypeRunthroughWait(prototypeRunthroughScaleDelayMs(50, speed));

        if (cancelled || playbackTokenRef.current !== token) return;

        if (!enterField && !currentBeat.tab && currentBeat.cursorTarget) {
          await animateCursorTo(currentBeat.cursorTarget, currentBeat.click);
        }
      }

      if (cancelled || playbackTokenRef.current !== token) return;

      const activeController = controllerKey
        ? controllersRef.current.get(controllerKey)
        : null;

      if (currentBeat.action && activeController) {
        await currentBeat.action(activeController);
      }

      if (cancelled || playbackTokenRef.current !== token) return;

      if (currentBeat.navigateTo) {
        await prototypeRunthroughNavigatePreserving(
          navigateRef,
          locationRef,
          currentBeat.navigateTo,
        );
        setCursor({ visible: false, x: 0, y: 0, clicking: false });
      }

      if (cancelled || playbackTokenRef.current !== token) return;

      await prototypeRunthroughWait(
        prototypeRunthroughScaleDelayMs(currentBeat.durationMs ?? 800, speed),
      );

      if (cancelled || playbackTokenRef.current !== token) return;

      if (beatIndex >= scenario.beats.length - 1) {
        playUntilBeatIndexRef.current = null;
        if (scenario.completedCheckpoint) {
          await applyCheckpointToController(scenario, scenario.completedCheckpoint);
        }
        setCursor({ visible: false, x: 0, y: 0, clicking: false });
        setPlaybackProgress(1);
        setStatus('completed');
        return;
      }

      setBeatIndex((current) => current + 1);
    }

    runBeat();

    return () => {
      cancelled = true;
    };
  }, [
    applyCheckpointToController,
    status,
    scenario,
    currentBeat,
    currentBeatNeedsController,
    beatIndex,
    animateCursorTo,
    animateEnterAffordance,
    animateTabAffordance,
    controllerWaitVersion,
    syncStepParamToUrl,
  ]);

  const setPlaybackSpeedSafe = useCallback((nextSpeed) => {
    const parsed = Number(nextSpeed);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setPlaybackSpeed(parsed);
  }, []);

  const value = useMemo(() => ({
    scenario,
    scenarioId,
    beatIndex,
    playbackSpeed,
    status,
    isActive,
    currentBeat,
    startScenario,
    stop,
    play,
    playUntilNextStep,
    pause,
    restart,
    refreshActiveScenario,
    seekToBeat,
    seekToProgress,
    seekToEnd,
    setPlaybackSpeed: setPlaybackSpeedSafe,
    registerRunthroughController,
  }), [
    scenario,
    scenarioId,
    beatIndex,
    playbackSpeed,
    status,
    isActive,
    currentBeat,
    startScenario,
    stop,
    play,
    playUntilNextStep,
    pause,
    restart,
    refreshActiveScenario,
    seekToBeat,
    seekToProgress,
    seekToEnd,
    setPlaybackSpeedSafe,
    registerRunthroughController,
  ]);

  return (
    <PrototypeRunthroughContext.Provider value={value}>
      <PrototypeRunthroughPlaybackProgressContext.Provider value={playbackProgress}>
        <PrototypeRunthroughCursorStateContext.Provider value={cursor}>
          {children}
        </PrototypeRunthroughCursorStateContext.Provider>
      </PrototypeRunthroughPlaybackProgressContext.Provider>
    </PrototypeRunthroughContext.Provider>
  );
}

export function usePrototypeRunthrough() {
  const context = useContext(PrototypeRunthroughContext);
  if (!context) {
    throw new Error('usePrototypeRunthrough must be used inside PrototypeRunthroughProvider');
  }
  return context;
}

export function usePrototypeRunthroughPlaybackProgress() {
  return useContext(PrototypeRunthroughPlaybackProgressContext);
}

export function usePrototypeRunthroughCursorState() {
  return useContext(PrototypeRunthroughCursorStateContext);
}

/**
 * Registers a view's checkpoint controller for the lifetime of the component.
 * `controller` is rebuilt whenever `deps` change, matching useEffect semantics.
 */
export function usePrototypeRunthroughController(controllerKey, buildController, deps) {
  const { registerRunthroughController } = usePrototypeRunthrough();

  useEffect(() => {
    registerRunthroughController(controllerKey, buildController());
    return () => registerRunthroughController(controllerKey, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controllerKey, registerRunthroughController, ...(deps ?? [])]);
}
