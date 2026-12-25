// D-STAR repeaters: a callsign of up to 7 letters and digits, a space and the
// module letter, as RPT("VE3YYZ B") in a list (scripts/chlist.py). An image
// keeps one in 40 bits: base 37 of the 7 characters (space 0, A-Z 1 to 26,
// 0-9 27 to 36), times 8, plus the module (A 0 to H 7); under 8 is none.
// Arithmetic only: the value doesn't fit JavaScript's 32-bit shifts.

const CHARS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** "VE3YYZ B" to its callsign and module, or null: at least one space between
 *  them, or 8 characters in all, as the radio's own settings have it */
export function splitRpt(text: string): { call: string; module: string } | null {
  const t = text.trim().toUpperCase();
  const m = /^([A-Z0-9]{1,7}) +([A-H])$/.exec(t) ?? /^([A-Z0-9]{7})([A-H])$/.exec(t);
  return m ? { call: m[1], module: m[2] } : null;
}

/** The repeater as shown and written */
export const rptWord = (call: string, module: string) => `${call} ${module}`;

/** "VE3YYZ B" to the 40 bits an image keeps, or null */
export function packRpt(text: string): number | null {
  const r = splitRpt(text);
  if (!r) return null;
  let v = 0;
  for (const c of r.call.padEnd(7)) v = v * 37 + CHARS.indexOf(c);
  return v * 8 + "ABCDEFGH".indexOf(r.module);
}

/** The 40 bits back to "VE3YYZ B"; "" for none */
export function unpackRpt(v: number): string {
  if (v < 8) return "";
  const letter = "ABCDEFGH"[v % 8];
  let n = Math.floor(v / 8);
  let call = "";
  for (let i = 0; i < 7; i++) {
    call = CHARS[n % 37] + call;
    n = Math.floor(n / 37);
  }
  const word = rptWord(call.trimEnd(), letter);
  return n === 0 && splitRpt(word) ? word : "";
}
