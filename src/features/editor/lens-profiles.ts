import { matchesLens, validateLensProfile, type LensProfile } from "./optics";
import type { PhotoMetadata } from "./photo-metadata";
const storageKey = "rawer.lens-profiles.v1";
export function parseLensProfiles(text: string): LensProfile[] {
  const json: unknown = JSON.parse(text);
  const values = Array.isArray(json) ? json : [json];
  if (!values.length || values.length > 100)
    throw new Error("请选择包含 1 到 100 个镜头配置的文件");
  values.forEach(validateLensProfile);
  return values;
}
export function readLensProfiles(): LensProfile[] {
  try {
    return parseLensProfiles(localStorage.getItem(storageKey) ?? "[]");
  } catch {
    return [];
  }
}
export function saveLensProfiles(profiles: LensProfile[]) {
  localStorage.setItem(storageKey, JSON.stringify(profiles));
}
export const lensProfileKey = (p: LensProfile) => JSON.stringify([p.make, p.model, p.name]);
export function mergeLensProfiles(current: LensProfile[], imported: LensProfile[]) {
  return [...new Map([...current, ...imported].map((p) => [lensProfileKey(p), p])).values()].slice(
    -100,
  );
}
export const findLensProfile = (profiles: LensProfile[], metadata?: PhotoMetadata) =>
  profiles.find((p) => matchesLens(p, metadata));
