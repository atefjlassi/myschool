/** The tick of a teacher on a finished exercise. The badge under it says "Enregistré". */
export function SavedTick() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 64 64"
      className="mb-2 size-16 fill-none stroke-success"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        pathLength={1}
        strokeWidth={4.5}
        className="animate-draw stroke-drawn"
        d="M54 30 C54 46 44 56 31 55 C16 54 8 42 10 28 C12 14 26 7 39 11"
      />
      <path
        pathLength={1}
        strokeWidth={6}
        className="animate-draw-after stroke-drawn"
        d="M20 31 L31 43 L57 11"
      />
    </svg>
  );
}
