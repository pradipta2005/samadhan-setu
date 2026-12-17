import { getLanguageLabel } from "../constants";

const SCRIPT_RANGES: Array<{ name: string; regex: RegExp }> = [
  { name: "Bengali", regex: /[\u0980-\u09FF]/ },
  { name: "Devanagari", regex: /[\u0900-\u097F]/ },
  { name: "Tamil", regex: /[\u0B80-\u0BFF]/ },
  { name: "Telugu", regex: /[\u0C00-\u0C7F]/ },
  { name: "Gujarati", regex: /[\u0A80-\u0AFF]/ },
  { name: "Gurmukhi", regex: /[\u0A00-\u0A7F]/ },
  { name: "Kannada", regex: /[\u0C80-\u0CFF]/ },
  { name: "Malayalam", regex: /[\u0D00-\u0D7F]/ },
  { name: "Odia", regex: /[\u0B00-\u0B7F]/ },
  { name: "Urdu", regex: /[\u0600-\u06FF]/ },
];

export function detectScript(text: string): string {
  for (const { name, regex } of SCRIPT_RANGES) {
    if (regex.test(text)) {
      return name;
    }
  }
  return "Latin/English";
}

export function isCrossLingualMatch(
  sourceText: string,
  targetText: string,
  targetLanguageCode?: string
): { isCrossLingual: boolean; label: string } {
  const sourceScript = detectScript(sourceText);
  const targetScript = detectScript(targetText);
  if (sourceScript !== targetScript) {
    const label = targetLanguageCode
      ? getLanguageLabel(targetLanguageCode)
      : targetScript;
    return { isCrossLingual: true, label };
  }
  return { isCrossLingual: false, label: targetScript };
}
