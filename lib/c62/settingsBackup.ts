// The radio's settings as a file: "key": "value" as the radio sends them over
// the PC link, with what the file is and when it was made.

const FORMAT = "super62-settings";

export function writeBackup(values: Record<string, string>, when: Date): string {
  return `${JSON.stringify({ format: FORMAT, version: 1, date: when.toISOString(), settings: values }, null, 2)}\n`;
}

/** The settings of a backup, or null if the text isn't one */
export function readBackup(text: string): Record<string, string> | null {
  try {
    const f: unknown = JSON.parse(text);
    if (typeof f !== "object" || f === null || !("format" in f) || f.format !== FORMAT || !("settings" in f)) return null;
    const { settings } = f;
    if (typeof settings !== "object" || settings === null || Array.isArray(settings)) return null;
    return Object.fromEntries(Object.entries(settings).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return null;
  }
}
