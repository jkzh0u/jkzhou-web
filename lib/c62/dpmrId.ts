// dPMR IDs as they are dialled and as they are sent (24 bits), as
// protocols/DPMR/DpmrTx.c and scripts/chlist.py have them: ETSI TS 102 490
// A.2.1.1.6 (seven digits, * in the last four for a talkgroup) and 8.1.1
// (common IDs, #nnFFFF)

const ALL_CALL = 0xf833a6;
const ALL_PREFIX = 0xf8339c;
/** What 0 stands for in the settings: called 000000*, own 0000001 */
export const DPMR_CALLED_DEFAULT = 10;
export const DPMR_OWN_DEFAULT = 1;

/** An ID's seven characters, or # and its hex digits where it is no number */
export function dpmrIdText(id: number): string {
  if (id >= ALL_PREFIX && id <= ALL_CALL) return `${id === ALL_CALL ? "*" : id - ALL_PREFIX}******`;
  let rest = id;
  let text = "";
  for (let i = 0; i < 4; i++) {
    text = "0123456789*"[rest % 11] + text;
    rest = Math.floor(rest / 11);
  }
  if (rest > 999) return `#${id.toString(16).toUpperCase().padStart(6, "0")}`;
  return String(rest).padStart(3, "0") + text;
}

/** The ID of a text, 0 if it is none; own: this radio's, so no * */
export function dpmrParseId(typed: string, own = false): number {
  const text = typed.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(text)) return parseInt(text.slice(1), 16);
  if (own && text.includes("*")) return 0;
  if (text === "*******") return ALL_CALL;
  if (/^[0-9]\*{6}$/.test(text)) return ALL_PREFIX + Number(text[0]);
  if (!text || text.length > 7 || !/^[0-9]*\*{0,4}$/.test(text) || /^(0*|[0-9]0{6})$/.test(text)) return 0;
  return [...text.padStart(7, "0")].reduce((v, d, i) => v * (i > 2 ? 11 : 10) + (d === "*" ? 10 : Number(d)), 0);
}

/** An ID as it can be typed again: #nnnnnn where its characters are no dialled ones ("008*526") */
export function dpmrIdWord(id: number): string {
  const text = dpmrIdText(id);
  return dpmrParseId(text) === id ? text : `#${id.toString(16).toUpperCase().padStart(6, "0")}`;
}

/** A talkgroup's or an All Call's ID */
export const dpmrIsGroup = (id: number) => dpmrIdText(id).includes("*");

/** A common ID (16 ones at the end) that is no dialled number as well */
function isIsf(id: number): boolean {
  return (id & 0xffff) === 0xffff && id >>> 16 !== 0 && !/^\d+\**$/.test(dpmrIdText(id));
}

/** The channel code sent: the setting's (code + 1), or 0: the one the standards give the frequency */
export function dpmrTxCode(setting: number, txHz: number, called: number): number {
  if (setting) return (setting - 1) % 64;
  if (txHz >= 446000000 && txHz < 446200000) {
    const n = Math.floor(((txHz - 446000000) % 100000) / 6250);
    return isIsf(called) ? n + 1 : n + 48;
  }
  return Math.floor((txHz % 400000) / 6250);
}
