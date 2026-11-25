/** `?runthroughPlay=1` starts playback once the story is parked at its opening beat. */
export const PROTOTYPE_RUNTHROUGH_PLAY_PARAM = 'runthroughPlay';

export function prototypeRunthroughBeat(id, label, {
  cursorTarget,
  click = false,
  durationMs = 900,
  action,
  thinking,
  isKeyStep = false,
  hideCursor = false,
  tab = false,
  skipEnter = false,
  navigateTo = null,
  stateNote = null,
} = {}) {
  return {
    id,
    label,
    cursorTarget,
    click,
    durationMs,
    action,
    thinking,
    isKeyStep,
    // Beats driven by the keyboard rather than the pointer, where a parked
    // cursor would read as the thing making the change.
    hideCursor,
    // The beat after typing otherwise draws an Enter key. Set when that key
    // would submit nothing, or when the next gesture is Tab.
    ...(skipEnter ? { skipEnter: true } : {}),
    // Tab accepts inline text. The key sits at `cursorTarget`, where that text starts.
    ...(tab ? { tab: true } : {}),
    // Click that leaves the current page. The player navigates; the cursor does not.
    ...(navigateTo ? { navigateTo } : {}),
    // Set when this beat is in a major system state. The timeline draws a step
    // at the first beat of each state and shows the title with the beat's line.
    stateNote,
  };
}

/** Beat indexes marked as keypoints. Back and forward restore these directly. */
export function prototypeRunthroughGetKeypointBeatIndices(beats) {
  const indices = [];
  for (let index = 0; index < (beats?.length ?? 0); index += 1) {
    if (beats[index]?.isKeyStep) indices.push(index);
  }
  return indices;
}

/** Beat indexes where a state begins. A repeated title on the next beat is the same step. */
export function prototypeRunthroughGetStateStepBeatIndices(beats) {
  const indices = [];
  for (let index = 0; index < (beats?.length ?? 0); index += 1) {
    const title = beats[index]?.stateNote?.title;
    if (!title) continue;
    const previousTitle = index > 0 ? beats[index - 1]?.stateNote?.title : null;
    if (title !== previousTitle) indices.push(index);
  }
  return indices;
}

/** 1-based state-step number for this beat, or 0 before the first state. */
export function prototypeRunthroughGetStateStepNumber(beats, beatIndex) {
  const steps = prototypeRunthroughGetStateStepBeatIndices(beats);
  let number = 0;
  for (let index = 0; index < steps.length; index += 1) {
    if (steps[index] <= beatIndex) number = index + 1;
    else break;
  }
  return number;
}
