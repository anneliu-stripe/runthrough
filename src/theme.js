/** System font used by the transport bar and key affordances. */
export const RUNTHROUGH_FONT = '-apple-system, "system-ui", "Segoe UI", Roboto, Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"';

/**
 * Above a typical Sail layer stack (1100) and a developers bar (1200), so the
 * timeline stays clickable while overlays are open. Prototypes that use a
 * different layer scale can pass `barZIndex` to the player.
 */
export const RUNTHROUGH_BAR_Z_INDEX = 1210;

/** The fake cursor and key chips paint above the transport bar. */
export const RUNTHROUGH_CURSOR_Z_INDEX = 1400;
