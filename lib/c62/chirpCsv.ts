// CHIRP's CSV files (https://chirpmyradio.com) to and from channels. Whatever
// a channel here can't hold is noted, with the row it came from: nothing is
// dropped without a word.

import { CTCSS, DCS } from "./chlist";
import { cleanRpt, newChannel, plainText, type Channel, type Mode } from "./chlistModel";

/** What the radio receives, and where it transmits (openrtx core/tx_band.h) */
const RX_MIN = 18_000_000;
const RX_MAX = 600_000_000;
const TX_BANDS = [
  [137_000_000, 174_000_000],
  [400_000_000, 480_000_000],
];
/** Channel names as the radio's own editor holds them (CHE_NAME_MAX) */
const NAME_MAX = 31;

/** The same thing said of some rows, numbered as a spreadsheet does: 1 is the headings */
export type ChirpNote = { text: string; rows: number[] };
export type ChirpImport = {
  channels: Channel[];
  /** Rows that gave no channel, and why */
  skipped: ChirpNote[];
  /** Channels that aren't quite as in the file, and how */
  changed: ChirpNote[];
  /** Why the file doesn't read at all, "" when it does */
  error: string;
};

/** CSV to rows of cells: "quoted" cells may hold the separator, "" and line ends */
export function csvRows(text: string, by = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\ufeff/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') cell += s[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (c === by) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** MHz to whole Hz, digit by digit: no floating point. null: not a number */
function hzOf(text: string): number | null {
  const m = /^(\d{0,5})(?:[.,](\d*))?$/.exec(text.trim());
  if (!m || !(m[1] || m[2])) return null;
  const frac = (m[2] ?? "").padEnd(7, "0");
  return Number(m[1]) * 1_000_000 + Number(frac.slice(0, 6)) + (frac[6] >= "5" ? 1 : 0);
}

const heading = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** CHIRP's modes the radio has, all but FM's kinds */
const DIGITAL: Record<string, Mode> = { DV: "DSTAR", DN: "YSF", DMR: "DMR", P25: "P25" };
const MODE_NOTE: Record<string, string> = {
  DMR: "DMR: the file has no colour code, timeslot or talkgroup. the radio's settings are used until you set them",
  P25: "P25: the file has no NAC or talkgroup. the radio's settings are used until you set them",
  DN: "DN: added as YSF",
  AUTO: "mode Auto: added as FM, 25 kHz",
  NAM: "narrow AM: added as AM, which has one width",
};

/** Read a CHIRP CSV file */
export function parseChirp(text: string): ChirpImport {
  const out: ChirpImport = { channels: [], skipped: [], changed: [], error: "" };
  const say = (to: ChirpNote[], text: string, row: number) => {
    const same = to.find((n) => n.text === text);
    if (!same) to.push({ text, rows: [row] });
    else if (!same.rows.includes(row)) same.rows.push(row);
  };

  // The headings: the first line with Frequency in it. A spreadsheet may have
  // saved the file with semicolons or tabs
  let rows: string[][] = [];
  let head = -1;
  for (const by of [",", ";", "\t"]) {
    rows = csvRows(text, by);
    head = rows.findIndex((r) => r.length > 1 && r.some((c) => heading(c) === "frequency"));
    if (head >= 0) break;
  }
  if (head < 0) return { ...out, error: "no Frequency column: this isn't a CSV file from CHIRP." };
  const columns = new Map<string, number>();
  rows[head].forEach((c, i) => {
    if (!columns.has(heading(c))) columns.set(heading(c), i);
  });

  for (let i = head + 1; i < rows.length; i++) {
    if (rows[i].every((c) => !c.trim())) continue;
    const n = i + 1;
    const cell = (name: string) => (rows[i][columns.get(name) ?? -1] ?? "").trim();
    const skip = (why: string) => say(out.skipped, why, n);
    const note = (what: string) => say(out.changed, what, n);

    const rx = hzOf(cell("frequency"));
    if (!rx) {
      skip(cell("frequency") ? `"${cell("frequency")}" isn't a frequency` : "no frequency");
      continue;
    }
    if (rx < RX_MIN || rx > RX_MAX) {
      skip("outside 18 to 600 MHz, which the radio can't receive");
      continue;
    }
    const kind = cell("mode").toUpperCase() || "FM";
    const am = kind === "AM" || kind === "NAM";
    const digital = Object.hasOwn(DIGITAL, kind) ? DIGITAL[kind] : null;
    if (!digital && !am && !["FM", "NFM", "AUTO"].includes(kind)) {
      skip(kind === "WFM" ? "wide FM (WFM): a channel is 25 kHz at most" : `mode ${cell("mode")}: the radio doesn't have it`);
      continue;
    }
    if (Object.hasOwn(MODE_NOTE, kind)) note(MODE_NOTE[kind]);

    const c = newChannel(digital ?? "FM");
    c.rx = rx;
    c.width = kind === "NFM" || (digital && digital !== "DMR") ? 12500 : 25000;
    if (am) c.am = true;

    const full = plainText(cell("name"));
    c.name = full.slice(0, NAME_MAX).trim();
    if (!c.name) note(cell("name") ? "the name has no characters the radio can show: left empty" : "no name");
    else if (full.length > NAME_MAX) note(`name shortened to ${NAME_MAX} characters`);
    else if (full !== cell("name").replace(/\s+/g, " ")) note("name changed to plain letters");

    // Where it transmits; 0 is receive only, also when the file doesn't say well enough
    const duplex = cell("duplex").toLowerCase();
    const offset = hzOf(cell("offset"));
    let tx = 0;
    if (!duplex) tx = rx;
    else if (duplex === "off") tx = 0;
    else if (duplex === "+" || duplex === "-" || duplex === "split") {
      if (offset === null || (duplex === "split" && !offset)) {
        if (!am) note(`duplex ${duplex} without a good offset: receive only`);
      } else tx = duplex === "split" ? offset : duplex === "+" ? rx + offset : rx - offset;
    } else if (!am) note(`duplex "${cell("duplex")}" isn't known: receive only`);
    if (am) {
      if (duplex && duplex !== "off") note("AM is receive only: the transmit offset is left out");
      tx = 0;
    } else if (tx && (tx < RX_MIN || tx > RX_MAX)) {
      note("the transmit frequency is outside what the radio tunes: receive only");
      tx = 0;
    } else if (tx < 0) {
      note("the offset goes below 0 MHz: receive only");
      tx = 0;
    } else if (tx && !TX_BANDS.some(([from, to]) => tx >= from && tx <= to)) note("the radio only transmits from 137 to 174 and 400 to 480 MHz: it will just receive here");

    if (digital) {
      c.dmrTx = tx > 0;
      if (tx && tx !== rx) c.p25TxHz = tx;
    } else c.tx = tx;

    // Tones: what is sent, and what opens the squelch
    const tone = cell("tone").toUpperCase();
    if (tone && tone !== "NONE") {
      if (am || digital) note(`${am ? "AM" : "digital"} channels have no tones: left out`);
      else {
        const sides = { TONE: ["tone", ""], TSQL: ["ctone", "ctone"], "TSQL-R": ["ctone", ""], DTCS: ["dtcs", "dtcs"], "DTCS-R": ["dtcs", ""] } as Record<string, [string, string]>;
        let pair: [string, string] | null = Object.hasOwn(sides, tone) ? sides[tone] : null;
        if (tone === "CROSS") {
          const m = /^(tone|dtcs|)->(tone|dtcs|)$/i.exec(cell("crossmode").replace(/\s/g, ""));
          if (m) pair = [m[1].toLowerCase(), m[2] ? { tone: "ctone", dtcs: "rxdtcs" }[m[2].toLowerCase()]! : ""];
        }
        if (!pair) note(tone === "CROSS" ? `cross mode "${cell("crossmode")}" isn't known: no tones` : `tone mode "${cell("tone")}" isn't known: no tones`);
        else {
          if (tone.endsWith("-R")) note(`${tone} (squelch that closes on the tone) isn't possible: the tone is sent, but any signal opens the squelch`);
          const polarity = cell("dtcspolarity").toUpperCase();
          const read = (what: string, side: 0 | 1): string => {
            if (!what) return "";
            const lost = side ? "any signal opens the squelch" : "no tone is sent";
            if (what === "tone" || what === "ctone") {
              const given = cell(what === "tone" ? "rtonefreq" : "ctonefreq");
              const m = /^(\d{2,3})(?:[.,](\d)0*)?$/.exec(given);
              const tenths = m ? Number(m[1]) * 10 + Number(m[2] ?? 0) : 0;
              if (CTCSS.includes(tenths)) return String(tenths);
              note(given ? `${given} Hz isn't one of the radio's tones: ${lost}` : `the tone's frequency is missing: ${lost}`);
              return "";
            }
            // Files from before RxDtcsCode have one code for both ways
            const given = (what === "rxdtcs" && cell("rxdtcscode")) || cell("dtcscode");
            if (!/^[0-7]{1,3}$/.test(given) || !DCS.includes(parseInt(given, 8))) {
              note(given ? `DCS ${given} isn't one of the radio's codes: ${lost}` : `the DCS code is missing: ${lost}`);
              return "";
            }
            // The first letter is the transmitted code's polarity, the second the received one's
            return `D${given.padStart(3, "0")}${polarity[side] === "R" ? "I" : "N"}`;
          };
          const used = pair[0] === "dtcs" || pair[1].endsWith("dtcs");
          if (used && polarity && !/^[NR]{2}$/.test(polarity)) note(`DCS polarity "${cell("dtcspolarity")}" isn't known: normal where it doesn't say R`);
          c.txTone = read(pair[0], 0);
          c.rxTone = read(pair[1], 1);
        }
      }
    }

    if (digital === "DSTAR") {
      const rpt = cell("rpt1call");
      const word = cleanRpt(rpt);
      if (rpt && !word) note(`D-STAR repeater "${rpt}" doesn't read: left out`);
      else if (rpt && !tx) note("a receive only D-STAR channel keeps no repeater");
      else if (word) c.rpt = word;
      if (cell("rpt2call")) note("RPT2CALL isn't kept in the list");
      if (!["", "CQCQCQ"].includes(cell("urcall").toUpperCase())) note("URCALL isn't kept: D-STAR to, in the radio's settings, is used");
      if (Number(cell("dvcode"))) note("the D-STAR digital code isn't kept");
    }
    if (cell("skip")) note("scan skip isn't kept: mark the channel to skip on the radio");
    if (cell("comment")) note("comment left out");
    if (cell("power")) note("power isn't kept: it's set on the radio");
    out.channels.push(c);
  }
  if (!out.channels.length && !out.skipped.length) out.error = "the file has no channels in it.";
  return out;
}

/** Rows in a few words: "row 4", "rows 2 to 40, 44" */
export function rowsText(rows: number[]): string {
  const runs: [number, number][] = [];
  for (const r of rows) {
    const last = runs[runs.length - 1];
    if (last && r === last[1] + 1) last[1] = r;
    else runs.push([r, r]);
  }
  return `${rows.length === 1 ? "row" : "rows"} ${runs.map(([a, b]) => (a === b ? a : `${a} ${b === a + 1 ? "and" : "to"} ${b}`)).join(", ")}`;
}

const COLUMNS =
  "Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,DtcsCode,DtcsPolarity,RxDtcsCode,CrossMode,Mode,TStep,Skip,Power,Comment,URCALL,RPT1CALL,RPT2CALL,DVCODE";

/** The FM and AM channels as a CSV file CHIRP opens; the others aren't in it */
export function writeChirp(channels: Channel[]): string {
  const mhz = (hz: number) => `${Math.floor(hz / 1_000_000)}.${String(hz % 1_000_000).padStart(6, "0")}`;
  const isDcs = (t: string) => t.startsWith("D");
  const kind = (t: string) => (!t ? "" : isDcs(t) ? "DTCS" : "Tone");
  const ctcss = (t: string) => (t && !isDcs(t) ? `${t.slice(0, -1)}.${t.slice(-1)}` : "88.5");
  const code = (t: string) => (isDcs(t) ? t.slice(1, 4) : "023");
  const letter = (t: string) => (isDcs(t) && t.endsWith("I") ? "R" : "N");
  const quote = (s: string) => (/[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = channels
    .filter((c) => c.mode === "FM")
    .map((c, i) => {
      const [tx, rx] = c.am ? ["", ""] : [c.txTone, c.rxTone];
      // Offsets under 50 MHz as an offset, more as a frequency of its own
      const shift = c.tx - c.rx;
      const split = Math.abs(shift) >= 50_000_000;
      const [duplex, offset] = !c.tx || c.am ? ["off", 0] : !shift ? ["", 0] : split ? ["split", c.tx] : [shift > 0 ? "+" : "-", Math.abs(shift)];
      let mode = "";
      let ctone = ctcss(rx);
      if (tx && !rx && !isDcs(tx)) mode = "Tone";
      else if (tx && tx === rx && !isDcs(tx)) mode = "TSQL";
      else if (isDcs(tx) && isDcs(rx) && code(tx) === code(rx)) mode = "DTCS";
      else if (tx || rx) mode = "Cross";
      if (mode === "Tone") ctone = ctcss(tx);
      const cross = mode === "Cross" ? `${kind(tx)}->${kind(rx)}` : "Tone->Tone";
      return [i + 1, quote(c.name), mhz(c.rx), duplex, mhz(offset), mode, ctcss(tx), ctone, code(tx), letter(tx) + letter(rx), code(rx), cross, c.am ? "AM" : c.width === 12500 ? "NFM" : "FM", "5.00", "", "", "", "", "", "", ""].join(",");
    });
  return [COLUMNS, ...lines].join("\r\n") + "\r\n";
}
