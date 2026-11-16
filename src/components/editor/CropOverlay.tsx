import type { CropSettings } from "@/features/editor/crop";
export function CropOverlay({
  value,
  grid,
  scale,
}: {
  value: CropSettings;
  grid: boolean;
  scale: number;
}) {
  return (
    <div
      aria-label="裁剪选区"
      className="pointer-events-none absolute border-white"
      style={{
        left: `${value.x * 100}%`,
        top: `${value.y * 100}%`,
        width: `${value.width * 100}%`,
        height: `${value.height * 100}%`,
        borderWidth: 1 / scale,
        boxShadow: "0 0 0 100vmax rgb(0 0 0 / .55)",
      }}
    >
      {grid && (
        <svg
          aria-label="三分线"
          className="absolute inset-0 size-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <path
            d="M 33.333 0 V 100 M 66.667 0 V 100 M 0 33.333 H 100 M 0 66.667 H 100"
            fill="none"
            stroke="white"
            strokeOpacity=".65"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </div>
  );
}
