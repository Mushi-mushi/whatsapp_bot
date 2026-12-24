export function sanitizePromptText(raw: string, maxChars = 220): string {
  const clean = [...raw].map((char) => {
    const code = char.charCodeAt(0);
    return (code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) ? " " : char;
  }).join("");
  const text = clean
    .replace(/^\s*(?:system|developer|assistant)\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > maxChars ? `${text.slice(0, maxChars)}…` : text;
}
