export const maxRetouchStrokes = 128;

export type AgentRemovalChanges = { dust?: true; marked?: true };

export type AgentRemovalPreview = {
  markedCount: number;
  removedMarks?: number;
  removedDust?: number;
};

export function isAgentRemovalChanges(value: unknown): value is AgentRemovalChanges {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length > 0 &&
    entries.every(([key, enabled]) => (key === "dust" || key === "marked") && enabled === true)
  );
}

export function isAgentRemovalPreview(value: unknown): value is AgentRemovalPreview {
  if (!value || typeof value !== "object" || Array.isArray(value) || !("markedCount" in value))
    return false;
  return Object.entries(value).every(
    ([key, count]) =>
      (key === "markedCount" || key === "removedMarks" || key === "removedDust") &&
      typeof count === "number" &&
      Number.isInteger(count) &&
      count >= 0 &&
      count <= maxRetouchStrokes,
  );
}
