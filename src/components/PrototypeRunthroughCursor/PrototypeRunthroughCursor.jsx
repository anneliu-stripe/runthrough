import { createPortal } from 'react-dom';
import {
  usePrototypeRunthrough,
  usePrototypeRunthroughCursorState,
} from '../../contexts/PrototypeRunthrough.jsx';
import { RUNTHROUGH_CURSOR_Z_INDEX, RUNTHROUGH_FONT } from '../../theme.js';

const PROTOTYPE_RUNTHROUGH_CURSOR_Z_INDEX = RUNTHROUGH_CURSOR_Z_INDEX;
const PROTOTYPE_RUNTHROUGH_ENTER_COLOR = '#675DFF';
const PROTOTYPE_RUNTHROUGH_ENTER_PRESSED_COLOR = '#533AFD';
const PROTOTYPE_RUNTHROUGH_CURSOR_CLICK_COLOR = '#675DFF';
/** Pointer graphic. The tip in the 24-unit viewBox is (5.5, 3.5). */
const PROTOTYPE_RUNTHROUGH_CURSOR_SIZE = 40;
const PROTOTYPE_RUNTHROUGH_CURSOR_TIP_X = (5.5 / 24) * PROTOTYPE_RUNTHROUGH_CURSOR_SIZE;
const PROTOTYPE_RUNTHROUGH_CURSOR_TIP_Y = (3.5 / 24) * PROTOTYPE_RUNTHROUGH_CURSOR_SIZE;
const PROTOTYPE_RUNTHROUGH_CURSOR_RIPPLE_SIZE = 60;

function PrototypeRunthroughKeyAffordance({ x, y, pressed, label, icon }) {
  return (
    <div
      aria-hidden="true"
      data-prototype-runthrough-cursor
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        transform: `translate(${x}px, ${y}px) translateY(-50%) translateY(${pressed ? 1 : 0}px)`,
        zIndex: PROTOTYPE_RUNTHROUGH_CURSOR_Z_INDEX,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          height: '26px',
          padding: '0 8px 0 6px',
          borderRadius: '6px',
          backgroundColor: pressed
            ? PROTOTYPE_RUNTHROUGH_ENTER_PRESSED_COLOR
            : PROTOTYPE_RUNTHROUGH_ENTER_COLOR,
          boxShadow: pressed ? 'none' : '0 1px 0 #3C348F',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          color: '#fff',
          fontFamily: RUNTHROUGH_FONT,
          fontSize: '12px',
          lineHeight: '16px',
          fontWeight: 600,
        }}
      >
        {icon}
        {label}
      </div>
    </div>
  );
}

const PROTOTYPE_RUNTHROUGH_ENTER_ICON = (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path
      d="M2.2 4.2h5.6a1.8 1.8 0 0 1 0 3.6H4.4"
      stroke="#fff"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M4.4 6.1 2.4 7.9l2 1.8"
      stroke="#fff"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const PROTOTYPE_RUNTHROUGH_TAB_ICON = (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path
      d="M1.8 6h6.2"
      stroke="#fff"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
    <path
      d="M6.2 3.8 8.4 6 6.2 8.2"
      stroke="#fff"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M10 3.2v5.6"
      stroke="#fff"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  </svg>
);

const PROTOTYPE_RUNTHROUGH_CURSOR_CLICK_STYLES = `
@keyframes prototypeRunthroughCursorClickRipple {
  0% {
    transform: translate(-50%, -50%) scale(0.35);
    opacity: 0.85;
  }
  100% {
    transform: translate(-50%, -50%) scale(1.85);
    opacity: 0;
  }
}

[data-runthrough-pressing='true'] {
  background-color: rgba(103, 93, 255, 0.18) !important;
  box-shadow: inset 0 0 0 1px #675DFF !important;
}
`;

export default function PrototypeRunthroughCursor() {
  const { isActive } = usePrototypeRunthrough();
  const cursor = usePrototypeRunthroughCursorState();

  if (!isActive) return null;

  const pressStyles = (
    <style>{PROTOTYPE_RUNTHROUGH_CURSOR_CLICK_STYLES}</style>
  );

  if (!cursor.visible) {
    return createPortal(pressStyles, document.body);
  }

  if (cursor.entering || cursor.tabbing) {
    const tabbing = Boolean(cursor.tabbing);
    return createPortal(
      <PrototypeRunthroughKeyAffordance
        x={cursor.x}
        y={cursor.y}
        pressed={tabbing ? cursor.tabPressed : cursor.enterPressed}
        label={tabbing ? 'Tab' : 'Enter'}
        icon={tabbing ? PROTOTYPE_RUNTHROUGH_TAB_ICON : PROTOTYPE_RUNTHROUGH_ENTER_ICON}
      />,
      document.body,
    );
  }

  return createPortal(
    <>
      {pressStyles}
      <div
        aria-hidden="true"
        data-prototype-runthrough-cursor
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          width: `${PROTOTYPE_RUNTHROUGH_CURSOR_SIZE}px`,
          height: `${PROTOTYPE_RUNTHROUGH_CURSOR_SIZE}px`,
          transform: `translate(${cursor.x - PROTOTYPE_RUNTHROUGH_CURSOR_TIP_X}px, ${cursor.y - PROTOTYPE_RUNTHROUGH_CURSOR_TIP_Y}px)`,
          transition: 'transform 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
          zIndex: PROTOTYPE_RUNTHROUGH_CURSOR_Z_INDEX,
          pointerEvents: 'none',
        }}
      >
        {cursor.clicking ? (
          <div
            style={{
              position: 'absolute',
              left: `${PROTOTYPE_RUNTHROUGH_CURSOR_TIP_X}px`,
              top: `${PROTOTYPE_RUNTHROUGH_CURSOR_TIP_Y}px`,
              width: `${PROTOTYPE_RUNTHROUGH_CURSOR_RIPPLE_SIZE}px`,
              height: `${PROTOTYPE_RUNTHROUGH_CURSOR_RIPPLE_SIZE}px`,
              borderRadius: '50%',
              border: `2px solid ${PROTOTYPE_RUNTHROUGH_CURSOR_CLICK_COLOR}`,
              animation: 'prototypeRunthroughCursorClickRipple 520ms ease-out forwards',
            }}
          />
        ) : null}
        <div
          style={{
            transform: cursor.clicking ? 'scale(0.82)' : 'scale(1)',
            transformOrigin: `${PROTOTYPE_RUNTHROUGH_CURSOR_TIP_X}px ${PROTOTYPE_RUNTHROUGH_CURSOR_TIP_Y}px`,
            transition: 'transform 80ms ease-out',
          }}
        >
          <svg width={PROTOTYPE_RUNTHROUGH_CURSOR_SIZE} height={PROTOTYPE_RUNTHROUGH_CURSOR_SIZE} viewBox="0 0 24 24" fill="none">
            <path
              d="M5.5 3.5L18 12L11 13.5L9 20.5L5.5 3.5Z"
              fill={cursor.clicking ? PROTOTYPE_RUNTHROUGH_CURSOR_CLICK_COLOR : '#353A44'}
              stroke="#fff"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    </>,
    document.body,
  );
}
