export type EffectsParameters = {
  texture: number;
  clarity: number;
  dehaze: number;
  vignette: number;
  grain: number;
  grainSize: number;
  grainRoughness: number;
};

export type EffectsChanges = Partial<EffectsParameters>;

export const effectsParameterRanges = {
  texture: [-100, 100],
  clarity: [-100, 100],
  dehaze: [-100, 100],
  vignette: [-100, 100],
  grain: [0, 100],
  grainSize: [0, 100],
  grainRoughness: [0, 100],
} as const satisfies Record<keyof EffectsParameters, readonly [number, number]>;

/** Validate partial edits at the tool and response boundaries. */
export function isEffectsChanges(value: unknown): value is EffectsChanges {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length > 0 &&
    entries.every(([key, parameter]) => {
      if (!Object.prototype.hasOwnProperty.call(effectsParameterRanges, key)) return false;
      const [min, max] = effectsParameterRanges[key as keyof EffectsParameters];
      return (
        typeof parameter === "number" &&
        Number.isFinite(parameter) &&
        parameter >= min &&
        parameter <= max
      );
    })
  );
}
