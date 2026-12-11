export const updateIntervals = ["6h", "12h", "24h", "7d"] as const;

export type UpdateInterval = (typeof updateIntervals)[number];

export type UpdatePreferences = {
  autoUpdate: boolean;
  interval: UpdateInterval;
};

export const defaultUpdatePreferences: UpdatePreferences = {
  autoUpdate: true,
  interval: "24h",
};

export const updatePreferencesStorageKey = "rawer-update-preferences";

export function isUpdateInterval(value: unknown): value is UpdateInterval {
  return updateIntervals.includes(value as UpdateInterval);
}

export function parseUpdatePreferences(value: string): UpdatePreferences {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...defaultUpdatePreferences };
    }
    const candidate = parsed as Partial<UpdatePreferences>;
    return {
      autoUpdate:
        typeof candidate.autoUpdate === "boolean"
          ? candidate.autoUpdate
          : defaultUpdatePreferences.autoUpdate,
      interval: isUpdateInterval(candidate.interval)
        ? candidate.interval
        : defaultUpdatePreferences.interval,
    };
  } catch {
    return { ...defaultUpdatePreferences };
  }
}
