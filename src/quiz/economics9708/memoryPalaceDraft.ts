export type PalaceRouteDraft = {
  version: 1; choice: "example" | "custom" | null; setting: string;
  locations: Record<string, string>; scenes: Record<string, string>; reviewed: boolean; lessonRead: boolean;
};
export const emptyPalaceRoute = (): PalaceRouteDraft => ({ version: 1, choice: null, setting: "", locations: {}, scenes: {}, reviewed: false, lessonRead: false });
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const shortText = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
/** Optional owner-scoped draft UI state only. It never enters questions,
 * performance results, material presentations or accepted evidence. */
export function isPalaceRouteDraft(value: unknown, conceptIds: readonly string[]): value is PalaceRouteDraft {
  if (!object(value) || Object.keys(value).length !== 7 || !["version", "choice", "setting", "locations", "scenes", "reviewed", "lessonRead"].every(k => k in value)) return false;
  const ids = new Set(conceptIds);
  if (value.version !== 1 || value.choice !== null && value.choice !== "example" && value.choice !== "custom" ||
    !shortText(value.setting, 80) || typeof value.reviewed !== "boolean" || typeof value.lessonRead !== "boolean") return false;
  for (const [key, limit] of [["locations", 100], ["scenes", 600]] as const) {
    const record = value[key];
    if (!object(record) || Object.keys(record).length > ids.size || Object.entries(record).some(([id, text]) => !ids.has(id) || !shortText(text, limit))) return false;
  }
  const locations = value.locations, scenes = value.scenes;
  if (!object(locations) || !object(scenes)) return false;
  if (value.reviewed && value.choice === "custom" && (!value.setting.trim() || [...ids].some(id =>
    !shortText(locations[id], 100) || !locations[id].trim() || !shortText(scenes[id], 600) || !scenes[id].trim()))) return false;
  return !(value.reviewed && value.choice === null);
}
