import { describe, expect, it } from "vite-plus/test";
import { defaultUpdatePreferences, parseUpdatePreferences } from "./updatePreferences";

describe("update preferences", () => {
  it("uses defaults for missing or malformed storage values", () => {
    expect(parseUpdatePreferences("")).toEqual(defaultUpdatePreferences);
    expect(parseUpdatePreferences("{")).toEqual(defaultUpdatePreferences);
    expect(parseUpdatePreferences("null")).toEqual(defaultUpdatePreferences);
    expect(parseUpdatePreferences("[]")).toEqual(defaultUpdatePreferences);
  });

  it("keeps valid update preferences", () => {
    expect(parseUpdatePreferences('{"autoUpdate":false,"interval":"7d"}')).toEqual({
      autoUpdate: false,
      interval: "7d",
    });
  });

  it("normalizes fields independently when one value is invalid", () => {
    expect(parseUpdatePreferences('{"autoUpdate":false,"interval":"hourly"}')).toEqual({
      autoUpdate: false,
      interval: defaultUpdatePreferences.interval,
    });
    expect(parseUpdatePreferences('{"autoUpdate":false,"interval":"12h"}')).toEqual({
      autoUpdate: false,
      interval: defaultUpdatePreferences.interval,
    });
    expect(parseUpdatePreferences('{"autoUpdate":"no","interval":"1h"}')).toEqual({
      autoUpdate: defaultUpdatePreferences.autoUpdate,
      interval: "1h",
    });
  });
});
