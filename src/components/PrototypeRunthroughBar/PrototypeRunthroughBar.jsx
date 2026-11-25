import { createPortal } from 'react-dom';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NativeSelect } from '@sail/ui';
import {
  PROTOTYPE_RUNTHROUGH_PLAYBACK_SPEED_OPTIONS,
  usePrototypeRunthrough,
  usePrototypeRunthroughPlaybackProgress,
} from '../../contexts/PrototypeRunthrough.jsx';
import {
  prototypeRunthroughGetKeypointBeatIndices,
  prototypeRunthroughGetStateStepBeatIndices,
} from '../../data/prototypeRunthroughBeats.js';
import { RUNTHROUGH_BAR_Z_INDEX, RUNTHROUGH_FONT } from '../../theme.js';
import PrototypeRunthroughTimeline from './PrototypeRunthroughTimeline.jsx';

const PROTOTYPE_RUNTHROUGH_BAR_HEIGHT = 56;

export const PROTOTYPE_RUNTHROUGH_BAR_HEIGHT_EXPORT = PROTOTYPE_RUNTHROUGH_BAR_HEIGHT;

/**
 * The bar is fixed, so the layout can't lay out around it. It publishes its own
 * measured height here (the bar grows with the timeline) and the dashboard
 * reserves that much space at the bottom instead of being overlapped.
 */
export const PROTOTYPE_RUNTHROUGH_BAR_HEIGHT_CSS_VAR = '--prototype-runthrough-bar-height';

const prototypeRunthroughBarIconButtonStyle = {
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  color: '#A3ACBA',
  fill: '#A3ACBA',
  padding: '4px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
};

const prototypeRunthroughBarPrimaryIconButtonStyle = {
  background: '#675DFF',
  border: 'none',
  borderRadius: '999px',
  cursor: 'pointer',
  color: '#fff',
  fill: '#fff',
  width: '32px',
  height: '32px',
  padding: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
  boxShadow: '0 1px 3px rgba(103, 93, 255, 0.35)',
};

function PrototypeRunthroughBarIconButton({
  label,
  onClick,
  children,
  primary = false,
  disabled = false,
  style,
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      style={{
        ...(primary ? prototypeRunthroughBarPrimaryIconButtonStyle : prototypeRunthroughBarIconButtonStyle),
        ...style,
        ...(disabled ? { opacity: 0.4, cursor: 'default' } : null),
      }}
    >
      {children}
    </button>
  );
}

function PrototypeRunthroughBarStepIcon({ direction, size = 16 }) {
  const left = direction === 'back';
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      {left ? (
        <path d="M10.5 3.25L5.75 8L10.5 12.75L9.25 14L3.25 8L9.25 2L10.5 3.25Z" />
      ) : (
        <path d="M5.5 3.25L10.25 8L5.5 12.75L6.75 14L12.75 8L6.75 2L5.5 3.25Z" />
      )}
    </svg>
  );
}

function PrototypeRunthroughBarPlayIcon({ size = 16 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      <path d="M5.25 3.5L12.75 8L5.25 12.5V3.5Z" />
    </svg>
  );
}

function PrototypeRunthroughBarPlayUntilNextIcon({ size = 16 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      <path d="M2.75 3.75L8.75 8L2.75 12.25V3.75Z" />
      <circle cx="12.25" cy="8" r="1.75" />
    </svg>
  );
}

function PrototypeRunthroughBarPauseIcon({ size = 16 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      <path d="M4.75 3.25H6.75V12.75H4.75V3.25Z" />
      <path d="M9.25 3.25H11.25V12.75H9.25V3.25Z" />
    </svg>
  );
}

function PrototypeRunthroughBarCloseIcon({ size = 16 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      <path d="M4.1 3.2L8 7.1L11.9 3.2L12.8 4.1L8.9 8L12.8 11.9L11.9 12.8L8 8.9L4.1 12.8L3.2 11.9L7.1 8L3.2 4.1L4.1 3.2Z" />
    </svg>
  );
}

function PrototypeRunthroughBarSettingsIcon({ size = 16 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M8.48 3.47L9.71 2.04L11.99 3.25L11.49 5.08L12.16 6.15L14.02 6.5L14.11 9.08L12.28 9.56L11.68 10.67L12.31 12.46L10.12 13.83L8.79 12.48L7.52 12.53L6.29 13.96L4.01 12.75L4.51 10.92L3.84 9.85L1.98 9.5L1.89 6.92L3.72 6.44L4.32 5.33L3.69 3.54L5.88 2.17L7.21 3.52ZM8 5.95a2.05 2.05 0 1 0 0 4.1 2.05 2.05 0 1 0 0-4.1Z"
      />
    </svg>
  );
}

const PROTOTYPE_RUNTHROUGH_SHEET_EDGE_HEIGHT = 16;
const PROTOTYPE_RUNTHROUGH_SHEET_OPEN_RATIO = 0.28;

function prototypeRunthroughGetCurrentFocus(beats, beatIndex, isCompleted) {
  if (!beats.length) return null;

  const activeIndex = isCompleted ? beats.length - 1 : Math.min(beatIndex, beats.length - 1);
  const beat = beats[activeIndex];
  const stateSteps = prototypeRunthroughGetStateStepBeatIndices(beats);
  const stateIndex = stateSteps.filter((index) => index <= activeIndex).at(-1) ?? null;
  const stateBeat = stateIndex != null ? beats[stateIndex] : null;
  const stepNumber = stateSteps.length > 0
    ? Math.max(1, stateSteps.filter((index) => index <= activeIndex).length)
    : activeIndex + 1;
  const stepTitle = stateBeat?.stateNote?.title || beat?.label || '';
  const stepDescription = stateBeat?.stateNote?.description || '';
  const actionTitle = beat?.label && beat.label !== stepTitle ? beat.label : '';
  const thinking = beat?.thinking || '';
  const actionDescription = thinking && thinking !== stepDescription && thinking !== stepTitle
    ? thinking
    : '';

  return {
    stepNumber,
    stepTitle,
    stepDescription: stepDescription || (actionDescription ? '' : thinking),
    actionTitle,
    actionDescription,
  };
}

function prototypeRunthroughGetSheetOpenHeight(contentHeight) {
  const cap = Math.round(window.innerHeight * PROTOTYPE_RUNTHROUGH_SHEET_OPEN_RATIO);
  if (contentHeight <= 0) return Math.min(160, cap);
  return Math.min(contentHeight, cap);
}

function PrototypeRunthroughPullUp({
  focus,
  contentRef,
  playbackSpeed,
  onPlaybackSpeedChange,
}) {
  const [timingOpen, setTimingOpen] = useState(false);
  if (!focus) return null;

  return (
    <div ref={contentRef} style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', padding: '12px 16px 16px' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <section>
          <div style={{ fontSize: '11px', fontWeight: 600, color: '#B7B1FF', lineHeight: '14px' }}>
            {`Step ${focus.stepNumber}`}
          </div>
          {focus.stepTitle ? (
            <div style={{ fontSize: '14px', fontWeight: 600, color: '#F6F9FC', lineHeight: '20px', marginTop: '4px' }}>
              {focus.stepTitle}
            </div>
          ) : null}
          {focus.stepDescription ? (
            <div style={{ fontSize: '13px', color: '#C4CDD8', lineHeight: '18px', marginTop: '6px' }}>
              {focus.stepDescription}
            </div>
          ) : null}
        </section>
        {focus.actionTitle || focus.actionDescription ? (
          <section>
            <div style={{ fontSize: '11px', fontWeight: 600, color: '#B7B1FF', lineHeight: '14px' }}>
              User thoughts
            </div>
            {focus.actionTitle ? (
              <div style={{ fontSize: '14px', fontWeight: 600, color: '#F6F9FC', lineHeight: '20px', marginTop: '4px' }}>
                {focus.actionTitle}
              </div>
            ) : null}
            {focus.actionDescription ? (
              <div style={{ fontSize: '13px', color: '#E3E8EE', lineHeight: '18px', marginTop: '6px' }}>
                {focus.actionDescription}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px', flexShrink: 0 }}>
        <button
          type="button"
          aria-label="Timing"
          aria-expanded={timingOpen}
          onClick={() => setTimingOpen((open) => !open)}
          style={{
            width: '32px',
            height: '32px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            border: '1px solid #3C4250',
            borderRadius: '8px',
            background: timingOpen ? '#2B303B' : 'transparent',
            color: '#C4CDD8',
            fill: '#C4CDD8',
            cursor: 'pointer',
          }}
        >
          <PrototypeRunthroughBarSettingsIcon />
        </button>
        {timingOpen ? (
          <div style={{
            padding: '8px',
            borderRadius: '8px',
            backgroundColor: '#2B303B',
            border: '1px solid #3C4250',
          }}
          >
            <NativeSelect
              value={String(playbackSpeed)}
              onChange={(event) => onPlaybackSpeedChange(Number(event.target.value))}
              aria-label="Runthrough speed"
              css={{
                width: '88px',
                fontFamily: RUNTHROUGH_FONT,
                fontSize: '12px',
                color: '#F6F9FC',
                backgroundColor: '#1A1D23',
                borderColor: '#3C4250',
              }}
            >
              {PROTOTYPE_RUNTHROUGH_PLAYBACK_SPEED_OPTIONS.map((option) => (
                <option key={option.value} value={String(option.value)}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function prototypeRunthroughPointerStartsSheetDrag(event) {
  if (event.button !== 0) return false;
  const target = event.target;
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('[data-runthrough-sheet-edge]'));
}

function PrototypeRunthroughBarReplayIcon({ size = 16 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M12.5 8A4.5 4.5 0 1 1 8 3.5" strokeLinecap="round" />
      <path d="M12.5 3.5V7H9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function PrototypeRunthroughBar() {
  const {
    scenario,
    beatIndex,
    playbackSpeed,
    status,
    currentBeat,
    isActive,
    play,
    playUntilNextStep,
    pause,
    restart,
    stop,
    seekToBeat,
    seekToProgress,
    seekToEnd,
    setPlaybackSpeed,
  } = usePrototypeRunthrough();
  const playbackProgress = usePrototypeRunthroughPlaybackProgress();

  const [showTimeline, setShowTimeline] = useState(
    () => status !== 'idle',
  );
  const barRef = useRef(null);
  const pullUpRef = useRef(null);
  const dragRef = useRef(null);
  const sheetHeightRef = useRef(0);
  const openHeightRef = useRef(0);
  const expandedRef = useRef(false);
  const barVisible = Boolean(isActive && scenario);
  const isCompletedForDetail = status === 'completed';
  const currentFocus = useMemo(
    () => prototypeRunthroughGetCurrentFocus(scenario?.beats ?? [], beatIndex, isCompletedForDetail),
    [scenario?.beats, beatIndex, isCompletedForDetail],
  );
  const [sheetHeight, setSheetHeight] = useState(0);
  const [sheetExpanded, setSheetExpandedState] = useState(false);
  const [sheetDragging, setSheetDragging] = useState(false);
  const [sheetEdgeHover, setSheetEdgeHover] = useState(false);

  const setSheetHeightValue = useCallback((height) => {
    sheetHeightRef.current = height;
    setSheetHeight(height);
  }, []);

  const setSheetExpanded = useCallback((next) => {
    expandedRef.current = next;
    setSheetExpandedState(next);
    setSheetHeightValue(next ? openHeightRef.current : 0);
  }, [setSheetHeightValue]);

  useEffect(() => {
    const root = document.documentElement;

    if (!barVisible) {
      root.style.setProperty(PROTOTYPE_RUNTHROUGH_BAR_HEIGHT_CSS_VAR, '0px');
      return undefined;
    }

    const bar = barRef.current;
    if (!bar) return undefined;

    const publishHeight = () => {
      root.style.setProperty(
        PROTOTYPE_RUNTHROUGH_BAR_HEIGHT_CSS_VAR,
        `${Math.round(bar.getBoundingClientRect().height)}px`,
      );
    };

    publishHeight();

    const observer = new ResizeObserver(publishHeight);
    observer.observe(bar);

    return () => {
      observer.disconnect();
      root.style.setProperty(PROTOTYPE_RUNTHROUGH_BAR_HEIGHT_CSS_VAR, '0px');
    };
  }, [barVisible, showTimeline]);

  useEffect(() => {
    setShowTimeline(false);
  }, [scenario?.id]);

  useLayoutEffect(() => {
    expandedRef.current = false;
    setSheetExpandedState(false);
    setSheetHeightValue(0);
  }, [scenario?.id, setSheetHeightValue]);

  useLayoutEffect(() => {
    if (!barVisible) return undefined;

    const measure = () => {
      const contentHeight = pullUpRef.current?.scrollHeight ?? 0;
      const next = prototypeRunthroughGetSheetOpenHeight(contentHeight);
      openHeightRef.current = next;
      if (expandedRef.current && !dragRef.current) {
        setSheetHeightValue(next);
      }
    };

    measure();
    const content = pullUpRef.current;
    const observer = content ? new ResizeObserver(measure) : null;
    observer?.observe(content);
    window.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [barVisible, setSheetHeightValue, currentFocus]);

  const finishSheetDrag = useCallback((moved) => {
    const open = openHeightRef.current;
    dragRef.current = null;
    setSheetDragging(false);
    if (!moved) {
      setSheetExpanded(!expandedRef.current && open > 0);
      return;
    }
    setSheetExpanded(open > 0 && sheetHeightRef.current >= Math.min(36, open * 0.45));
  }, [setSheetExpanded]);

  const handleSheetPointerDown = useCallback((event) => {
    if (!prototypeRunthroughPointerStartsSheetDrag(event)) return;
    dragRef.current = {
      startY: event.clientY,
      startHeight: sheetHeightRef.current,
      moved: false,
    };
    setSheetDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const handleSheetPointerMove = useCallback((event) => {
    const drag = dragRef.current;
    if (!drag) return;
    const delta = drag.startY - event.clientY;
    if (Math.abs(delta) > 3) drag.moved = true;
    const next = Math.max(0, Math.min(openHeightRef.current, drag.startHeight + delta));
    setSheetHeightValue(next);
  }, [setSheetHeightValue]);

  const handleSheetPointerUp = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    finishSheetDrag(drag.moved);
  }, [finishSheetDrag]);

  const handleSheetKeyDown = useCallback((event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (openHeightRef.current <= 0) return;
    setSheetExpanded(!expandedRef.current);
  }, [setSheetExpanded]);

  useEffect(() => {
    if (status === 'playing' || status === 'completed' || status === 'paused') {
      setShowTimeline(true);
    }
  }, [status]);

  const handlePrimaryAction = useCallback(() => {
    if (status === 'playing') {
      pause();
      return;
    }

    if (!showTimeline) {
      setShowTimeline(true);
    }

    if (status === 'completed') {
      restart();
      return;
    }

    play();
  }, [pause, play, restart, showTimeline, status]);

  if (!isActive || !scenario) return null;

  const isPlaying = status === 'playing';
  const isCompleted = status === 'completed';
  const showReplayIcon = isCompleted && showTimeline;
  const stateSteps = prototypeRunthroughGetStateStepBeatIndices(scenario.beats);
  const keypoints = prototypeRunthroughGetKeypointBeatIndices(scenario.beats);
  const previousKeypoint = keypoints.filter((index) => index < beatIndex).at(-1) ?? null;
  const nextKeypoint = isCompleted
    ? null
    : keypoints.find((index) => index > beatIndex) ?? null;
  const hasNextStep = !isCompleted && (keypoints.length > 0
    ? nextKeypoint != null
    : stateSteps.length > 0
      ? stateSteps.some((index) => index > beatIndex)
      : beatIndex < scenario.beats.length - 1);
  const timelineSeekable = scenario.timelineSeek !== false && !scenario.blockSeek;

  return createPortal(
    <div
      ref={barRef}
      data-prototype-runthrough-bar
      onPointerDown={handleSheetPointerDown}
      onPointerMove={handleSheetPointerMove}
      onPointerUp={handleSheetPointerUp}
      onPointerCancel={handleSheetPointerUp}
      style={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        minHeight: `${PROTOTYPE_RUNTHROUGH_BAR_HEIGHT}px`,
        backgroundColor: '#1A1D23',
        borderTop: '1px solid #3C4250',
        boxShadow: sheetEdgeHover || sheetDragging
          ? 'inset 0 2px 0 #8892A2, 0 -2px 8px rgba(0, 0, 0, 0.35)'
          : '0 -2px 8px rgba(0, 0, 0, 0.35)',
        zIndex: RUNTHROUGH_BAR_Z_INDEX,
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        fontFamily: RUNTHROUGH_FONT,
        pointerEvents: 'auto',
      }}
    >
      <div
        role="button"
        tabIndex={0}
        data-runthrough-sheet-edge=""
        aria-expanded={sheetExpanded}
        aria-controls="prototype-runthrough-step-detail"
        aria-label={sheetExpanded ? 'Hide step description' : 'Show step description'}
        onKeyDown={handleSheetKeyDown}
        onPointerEnter={() => setSheetEdgeHover(true)}
        onPointerLeave={() => setSheetEdgeHover(false)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: `${PROTOTYPE_RUNTHROUGH_SHEET_EDGE_HEIGHT}px`,
          flexShrink: 0,
          cursor: sheetDragging ? 'grabbing' : 'grab',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: '36px',
            height: '4px',
            borderRadius: '999px',
            backgroundColor: sheetEdgeHover || sheetDragging ? '#C4CDD8' : '#677690',
          }}
        />
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '0 16px 8px',
        }}
      >
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: showTimeline ? 'auto 1fr' : 'auto 0fr',
          alignItems: 'center',
          gap: '12px',
          minWidth: 0,
          transition: 'grid-template-columns 0.35s ease',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {keypoints.length > 0 ? (
            <PrototypeRunthroughBarIconButton
              label="Previous keypoint"
              onClick={() => seekToBeat(previousKeypoint)}
              disabled={previousKeypoint == null || !timelineSeekable}
            >
              <PrototypeRunthroughBarStepIcon direction="back" />
            </PrototypeRunthroughBarIconButton>
          ) : null}
          <PrototypeRunthroughBarIconButton
            label={isPlaying ? 'Pause' : showReplayIcon ? 'Replay' : 'Play'}
            onClick={handlePrimaryAction}
            primary
          >
            {isPlaying ? (
              <PrototypeRunthroughBarPauseIcon />
            ) : showReplayIcon ? (
              <PrototypeRunthroughBarReplayIcon />
            ) : (
              <PrototypeRunthroughBarPlayIcon />
            )}
          </PrototypeRunthroughBarIconButton>
          <PrototypeRunthroughBarIconButton
            label="Play until next point"
            onClick={playUntilNextStep}
            disabled={!hasNextStep}
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '999px',
              border: '1px solid #3C4250',
              color: '#F6F9FC',
              fill: '#F6F9FC',
            }}
          >
            <PrototypeRunthroughBarPlayUntilNextIcon />
          </PrototypeRunthroughBarIconButton>
          {keypoints.length > 0 ? (
            <PrototypeRunthroughBarIconButton
              label="Next keypoint"
              onClick={() => seekToBeat(nextKeypoint)}
              disabled={nextKeypoint == null || !timelineSeekable}
            >
              <PrototypeRunthroughBarStepIcon direction="forward" />
            </PrototypeRunthroughBarIconButton>
          ) : null}
        </div>

        <div
          style={{
            minWidth: 0,
            overflow: 'visible',
            opacity: showTimeline ? 1 : 0,
            transition: 'opacity 0.25s ease',
            pointerEvents: showTimeline ? 'auto' : 'none',
          }}
        >
          <PrototypeRunthroughTimeline
            beats={scenario.beats}
            beatIndex={beatIndex}
            playbackProgress={playbackProgress}
            isCompleted={isCompleted}
            seekable={timelineSeekable}
            onSeek={seekToProgress}
            onSeekToBeat={seekToBeat}
            onSeekToEnd={seekToEnd}
          />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
        <PrototypeRunthroughBarIconButton label="Exit runthrough" onClick={stop}>
          <PrototypeRunthroughBarCloseIcon />
        </PrototypeRunthroughBarIconButton>
      </div>
      </div>
      <div
        id="prototype-runthrough-step-detail"
        aria-hidden={sheetHeight === 0}
        style={{
          height: `${sheetHeight}px`,
          overflowX: 'hidden',
          overflowY: sheetDragging ? 'hidden' : 'auto',
          transition: sheetDragging ? 'none' : 'height 180ms ease',
          flexShrink: 0,
          borderTop: sheetHeight > 0 ? '1px solid #3C4250' : 'none',
        }}
      >
        <PrototypeRunthroughPullUp
          contentRef={pullUpRef}
          focus={currentFocus}
          playbackSpeed={playbackSpeed}
          onPlaybackSpeedChange={setPlaybackSpeed}
        />
      </div>
    </div>,
    document.body,
  );
}
