import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  prototypeRunthroughGetStateStepBeatIndices,
  prototypeRunthroughGetStateStepNumber,
} from '../../data/prototypeRunthroughBeats.js';
import { RUNTHROUGH_FONT } from '../../theme.js';

function prototypeRunthroughTimelineGetClampedAnchorStyle(anchorLeft, width, containerWidth) {
  if (containerWidth <= 0) {
    return { left: `${anchorLeft * 100}%`, transform: 'translateX(-50%)' };
  }

  const halfWidth = width / 2;
  const centerPx = anchorLeft * containerWidth;
  const clampedCenterPx = Math.max(halfWidth, Math.min(containerWidth - halfWidth, centerPx));
  const leftPercent = (clampedCenterPx / containerWidth) * 100;

  return { left: `${leftPercent}%`, transform: 'translateX(-50%)' };
}

function PrototypeRunthroughAnchoredPanel({
  anchorLeft,
  width,
  containerRef,
  clamp = true,
  bottom = '28px',
  zIndex = 3,
  pointerEvents = 'none',
  panelRef = null,
  children,
  ...panelStyle
}) {
  const [anchorStyle, setAnchorStyle] = useState(() => (
    prototypeRunthroughTimelineGetClampedAnchorStyle(anchorLeft, width, 0)
  ));

  useLayoutEffect(() => {
    if (!clamp) {
      setAnchorStyle({ left: `${anchorLeft * 100}%`, transform: 'translateX(-50%)' });
      return undefined;
    }

    const container = containerRef.current;
    if (!container) return undefined;

    function updateAnchorStyle() {
      const containerWidth = container.getBoundingClientRect().width;
      setAnchorStyle(prototypeRunthroughTimelineGetClampedAnchorStyle(anchorLeft, width, containerWidth));
    }

    updateAnchorStyle();

    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(updateAnchorStyle)
      : null;
    observer?.observe(container);
    window.addEventListener('resize', updateAnchorStyle);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateAnchorStyle);
    };
  }, [anchorLeft, width, containerRef, clamp]);

  return (
    <div
      ref={panelRef}
      style={{
        position: 'absolute',
        bottom,
        width: `${width}px`,
        boxSizing: 'border-box',
        zIndex,
        pointerEvents,
        ...anchorStyle,
        ...panelStyle,
      }}
    >
      {children}
    </div>
  );
}

function prototypeRunthroughTimelineGetBeatDuration(beat) {
  return beat?.durationMs ?? 800;
}

function prototypeRunthroughTimelineGetMarkerPositions(beats) {
  const totalDuration = beats.reduce(
    (sum, beat) => sum + prototypeRunthroughTimelineGetBeatDuration(beat),
    0,
  );
  if (totalDuration <= 0) return [];

  let accumulated = 0;
  return beats.map((beat, index) => {
    const position = accumulated / totalDuration;
    accumulated += prototypeRunthroughTimelineGetBeatDuration(beat);
    return { beat, index, position };
  });
}

const PROTOTYPE_RUNTHROUGH_TIMELINE_END_MARKER = 'end';

const PROTOTYPE_RUNTHROUGH_TIMELINE_BLOCKED_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8" stroke="#353A44" stroke-width="1.4" stroke-linecap="round"/></svg>',
)}") 8 8, not-allowed`;

function PrototypeRunthroughStepHoverTooltip({
  beat,
  stepNumber,
  anchorLeft,
  containerRef,
  isEnd = false,
}) {
  if (!beat && !isEnd) return null;

  const stateLine = beat?.stateNote
    ? `${beat.stateNote.title}: ${beat.thinking || beat.stateNote.description}`
    : beat?.label;

  return (
    <PrototypeRunthroughAnchoredPanel
      anchorLeft={anchorLeft}
      width={beat?.stateNote ? 260 : 150}
      containerRef={containerRef}
      clamp={false}
      bottom="22px"
      backgroundColor="#F6F9FC"
      borderRadius="6px"
      boxShadow="0 2px 8px rgba(0, 0, 0, 0.35)"
      padding="6px 8px 8px"
      textAlign="center"
      fontFamily={RUNTHROUGH_FONT}
    >
      <div style={{ fontSize: '11px', fontWeight: 600, color: '#533AFD', lineHeight: '14px' }}>
        {isEnd ? 'End' : `Step ${stepNumber}`}
      </div>
      {isEnd ? null : (
        <div style={{ fontSize: '11px', color: '#353A44', lineHeight: '14px', marginTop: '2px' }}>
          {stateLine}
        </div>
      )}
    </PrototypeRunthroughAnchoredPanel>
  );
}

export default function PrototypeRunthroughTimeline({
  beats,
  beatIndex,
  playbackProgress,
  isCompleted,
  onSeek,
  onSeekToBeat,
  onSeekToEnd,
  seekable = true,
}) {
  const trackRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredMarkerIndex, setHoveredMarkerIndex] = useState(null);

  const markerPositions = useMemo(
    () => prototypeRunthroughTimelineGetMarkerPositions(beats),
    [beats],
  );
  const stateStepIndices = useMemo(
    () => prototypeRunthroughGetStateStepBeatIndices(beats),
    [beats],
  );
  const usesStateSteps = stateStepIndices.length > 0;
  const visibleMarkerPositions = useMemo(
    () => (usesStateSteps
      ? markerPositions.filter(({ index }) => stateStepIndices.includes(index))
      : markerPositions),
    [markerPositions, stateStepIndices, usesStateSteps],
  );

  const progress = isCompleted ? 1 : playbackProgress;

  const seekFromClientX = useCallback((clientX) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const nextProgress = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(nextProgress);
  }, [onSeek]);

  useEffect(() => {
    if (!isDragging) return undefined;

    function handleMouseMove(event) {
      seekFromClientX(event.clientX);
    }

    function handleMouseUp() {
      setIsDragging(false);
    }

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, seekFromClientX]);

  return (
    <div style={{ flex: 1, minWidth: 0, overflow: 'visible' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <span style={{ fontSize: '12px', color: '#A3ACBA', flexShrink: 0, fontFamily: RUNTHROUGH_FONT }}>
          {beatIndex + 1}/{beats.length}
        </span>
        <div
          ref={trackRef}
          style={{
            position: 'relative',
            flex: 1,
            height: '24px',
            display: 'flex',
            alignItems: 'center',
            cursor: seekable ? 'pointer' : PROTOTYPE_RUNTHROUGH_TIMELINE_BLOCKED_CURSOR,
          }}
          onMouseDown={(event) => {
            if (!seekable || event.button !== 0) return;
            setHoveredMarkerIndex(null);
            setIsDragging(true);
            seekFromClientX(event.clientX);
          }}
          role="slider"
          aria-label="Runthrough timeline"
          aria-disabled={seekable ? undefined : true}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          tabIndex={seekable ? 0 : -1}
          onKeyDown={(event) => {
            if (!seekable) return;
            if (event.key === 'ArrowRight') {
              event.preventDefault();
              onSeekToBeat(Math.min(beats.length - 1, beatIndex + 1));
            } else if (event.key === 'ArrowLeft') {
              event.preventDefault();
              onSeekToBeat(Math.max(0, beatIndex - 1));
            }
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              height: '4px',
              borderRadius: '999px',
              backgroundColor: '#3C4250',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 0,
              width: `${progress * 100}%`,
              height: '4px',
              borderRadius: '999px',
              backgroundColor: '#675DFF',
              pointerEvents: 'none',
            }}
          />

          {visibleMarkerPositions.map(({ beat, index, position }) => {
            const isActive = index === beatIndex && !isCompleted;
            const isPast = index < beatIndex || isCompleted;
            const stepNumber = usesStateSteps
              ? prototypeRunthroughGetStateStepNumber(beats, index)
              : index + 1;
            return (
              <button
                key={beat.id}
                type="button"
                aria-label={beat.stateNote
                  ? `Step ${stepNumber}. ${beat.stateNote.title}: ${beat.thinking || beat.stateNote.description}`
                  : beat.notes
                    ? `${beat.label}. ${beat.notes}`
                    : beat.label}
                onMouseDown={(event) => {
                  event.stopPropagation();
                }}
                onMouseEnter={() => setHoveredMarkerIndex(index)}
                onMouseLeave={() => setHoveredMarkerIndex((current) => (current === index ? null : current))}
                onClick={(event) => {
                  event.stopPropagation();
                  if (!seekable) return;
                  onSeekToBeat(index);
                }}
                style={{
                  position: 'absolute',
                  left: `${position * 100}%`,
                  top: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: '10px',
                  height: '10px',
                  borderRadius: '999px',
                  border: `2px solid ${isActive ? '#675DFF' : isPast ? '#675DFF' : '#1A1D23'}`,
                  backgroundColor: isActive ? '#F6F9FC' : isPast ? '#675DFF' : '#677690',
                  padding: 0,
                  cursor: seekable ? 'pointer' : PROTOTYPE_RUNTHROUGH_TIMELINE_BLOCKED_CURSOR,
                  zIndex: 1,
                  boxShadow: isActive ? '0 0 0 2px rgba(103, 93, 255, 0.35)' : 'none',
                }}
              />
            );
          })}

          <button
            type="button"
            aria-label="End of walkthrough"
            onMouseDown={(event) => {
              event.stopPropagation();
            }}
            onMouseEnter={() => setHoveredMarkerIndex(PROTOTYPE_RUNTHROUGH_TIMELINE_END_MARKER)}
            onMouseLeave={() => setHoveredMarkerIndex((current) => (
              current === PROTOTYPE_RUNTHROUGH_TIMELINE_END_MARKER ? null : current
            ))}
            onClick={(event) => {
              event.stopPropagation();
              if (!seekable) return;
              onSeekToEnd();
            }}
            style={{
              position: 'absolute',
              left: '100%',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              width: '10px',
              height: '10px',
              borderRadius: '999px',
              border: `2px solid ${isCompleted ? '#675DFF' : '#1A1D23'}`,
              backgroundColor: isCompleted ? '#F6F9FC' : '#677690',
              padding: 0,
              cursor: seekable ? 'pointer' : PROTOTYPE_RUNTHROUGH_TIMELINE_BLOCKED_CURSOR,
              zIndex: 1,
              boxShadow: isCompleted ? '0 0 0 2px rgba(103, 93, 255, 0.35)' : 'none',
            }}
          />

          <div
            style={{
              position: 'absolute',
              left: `${progress * 100}%`,
              top: '50%',
              transform: 'translate(-50%, -50%)',
              width: '14px',
              height: '14px',
              borderRadius: '999px',
              backgroundColor: '#675DFF',
              border: '2px solid #1A1D23',
              boxShadow: '0 1px 4px rgba(0, 0, 0, 0.4)',
              pointerEvents: 'none',
              zIndex: 2,
            }}
          />

          {hoveredMarkerIndex === PROTOTYPE_RUNTHROUGH_TIMELINE_END_MARKER ? (
            <PrototypeRunthroughStepHoverTooltip
              isEnd
              anchorLeft={1}
              containerRef={trackRef}
            />
          ) : null}

          {hoveredMarkerIndex != null && beats[hoveredMarkerIndex] ? (
            <PrototypeRunthroughStepHoverTooltip
              beat={beats[hoveredMarkerIndex]}
              stepNumber={usesStateSteps
                ? prototypeRunthroughGetStateStepNumber(beats, hoveredMarkerIndex)
                : hoveredMarkerIndex + 1}
              anchorLeft={markerPositions[hoveredMarkerIndex]?.position ?? 0}
              containerRef={trackRef}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
