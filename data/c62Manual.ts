// The C62 firmware's menus and settings, shown at /projects/c62/manual.
// Taken from the firmware's UI code (OpenRTX, c62/channels branch).
// In text, {name} is drawn as a key, e.g. {green} or {0}.

export type ManualTable = {
  columns: string[];
  rows: string[][];
};

export type ManualScreen = {
  src: string;
  alt: string;
  caption: string;
};

export type ManualPage = {
  id: string;
  title: string;
  screens?: ManualScreen[];
  paragraphs?: string[];
  table?: ManualTable;
  /** Small print after the table */
  note?: string;
};

export type ManualSection = {
  id: string;
  heading: string;
  paragraphs?: string[];
  pages: ManualPage[];
};

const shot = (file: string, alt: string, caption: string): ManualScreen => ({
  src: `/projects/c62-manual/${file}.png`,
  alt,
  caption,
});

export const manual: ManualSection[] = [
  {
    id: "keys",
    heading: "getting around",
    pages: [
      {
        id: "key-names",
        title: "keys",
        table: {
          columns: ["on the radio", "name", "in the menus"],
          rows: [
            ["{green} top left", "enter", "open the menu or a page, start or finish a change"],
            ["{red} top right", "esc", "back, or cancel a change"],
            ["{up} {down} round key", "up / down", "move, or change the value being edited"],
            ["{side} below the PTT", "side key", "held with a number: a shortcut"],
            ["{knob}", "power / volume", "volume is set in hardware, so there's no volume bar. wait 5 s after a change before turning off"],
            ["P1", "torch", "the white light on top, on any screen"],
          ],
        },
      },
    ],
  },
  {
    id: "screens",
    heading: "main screens",
    pages: [
      {
        id: "fm-screen",
        title: "FM",
        screens: [
          shot("fm-1-idle", "FM in VFO mode, 146.520 large with 00 small, 25k and 5W on line 1", "VFO, idle"),
          shot("fm-1c-typing", "typing a frequency: 462.6 in amber, then dashes", "typing a frequency"),
          shot("fm-2-receiving", "FM receiving, the frequency in green with Receiving S9 below", "receiving"),
          shot("fm-3-repeater-memory", "a repeater channel with TSQ 67.0 and a +5.0M shift", "a repeater channel"),
          shot("fm-4-transmitting", "transmitting, the channel in red with the MIC bar", "transmitting"),
          shot("fm-7-scanning-memory", "scanning the memory channels, Scan up Ch 3 in amber", "scanning"),
          shot("fm-8-spectrum", "the spectrum view: bars across 1 MHz, the strongest at 146.895", "spectrum view"),
          shot("fm-10-radio", "the FM radio playing 98.1 MHz, saved on 3", "FM radio"),
          shot("fm-12-replay", "an amber bar at the top: Replay 2/3, 4s of 12s", "instant replay"),
        ],
        paragraphs: [
          "line 1: width, tones (TSQ when both ways use one), repeater shift in amber, and power or RX only. the frequency turns green when the squelch opens and red while transmitting. the meter shows SIG with an amber squelch tick, and SQL, or MIC while transmitting.",
          "fast copy: hold {*} and key another radio right next to the C62 (within a metre or so). it reads the frequency and CTCSS or DCS, and {green} copies them to the VFO.",
          "scan: hold {0}. it goes through the FM channels in memory mode, or steps through the band in VFO mode, and stops where the squelch opens, so set squelch above off. {up} / {down} reverse it, any other key stops it.",
          "spectrum: side key + {0}. {up} / {down} move, {*} / {#} zoom from 200 kHz to 20 MHz, {green} tunes to the strongest signal. nothing is heard while it's open.",
          "instant replay: the last 30 s received (FM and TETRA) are kept. P2 replays the last transmission, P2 again goes back one more, holding P2 stops.",
          "DTMF: while transmitting, hold {0} to {9}, {*} or {#} to send its tone.",
          "FM radio: Menu › FM radio plays 87.5 to 108 MHz on the second receiver chip. {up} / {down} tune, held they seek; type a frequency (9 8 1 for 98.1), hold a number to save a station there, {*} / {#} go through saved ones. your FM channel still listens: the music ducks when someone talks, and PTT works as usual.",
          "FM channels can carry their tones, width and shift in the [channel list](/projects/c62/channels) with FM_CHANNEL.",
        ],
      },
      {
        id: "m17-screen",
        title: "M17",
        screens: [
          shot("m17-1-idle", "M17 in VFO mode: M17, CAN 0, to ALL and 5W on line 1, 433.475 large", "VFO, idle"),
          shot("m17-2-call", "receiving an M17 call: VA3XYZ large in green, to ALL M17-CAN C below", "receiving a call"),
        ],
        paragraphs: [
          "like FM. line 1 shows the mode, CAN, who you're calling (blue) and power. during a call the caller's callsign replaces the frequency in green, with who it's to and the reflector or their text below. red while transmitting.",
          "{#} sets who you call: type a callsign, {green} to set, {red} to cancel.",
        ],
      },
      {
        id: "tetra-screen",
        title: "TETRA",
        screens: [
          shot("tetra-2-cell", "T mode: CN Tower large, 422.66250 small, signal and decoding meters", "cell found"),
          shot("tetra-7-last-heard", "line 1 showing the last call heard, G 9001 1m ago", "last heard"),
          shot("tetra-4-call", "a group call: the talkgroup large, who talks and where, 0:12", "group call"),
          shot("tetra-5-call-followed", "a call followed to another carrier, 392.5625 in small grey", "call on another carrier"),
          shot("tetra-10-alarm", "red screen for an alarm talkgroup call", "alarm call"),
          shot("tetra-3-sds", "a short message: the sender in white, the text scrolling in yellow", "short message"),
          shot("tetra-2e-replay", "an amber Replay 1/2 bar over the TETRA screen", "instant replay"),
        ],
        paragraphs: [
          "receive only. line 1 shows the last call heard and how long ago (like Transit Control 25s ago), or a short message when one arrives. holding {*} switches it to the signal figures. the talkgroup of a call in progress replaces the frequency, turning red on an alarm call.",
          "{#} / {*} step through the talkgroup filter, holding {#} holds the current call's talkgroup. {0} opens the [calls list](#saved-calls), holding it (or pressing {red}) searches for the best signal. P2 replays the last call. the [field test](#field-test) shows what the receiver sees.",
        ],
      },
    ],
  },
  {
    id: "menu",
    heading: "the menu",
    paragraphs: [
      "{green} on the main screen opens it.",
    ],
    pages: [
      {
        id: "channels",
        title: "channels",
        screens: [shot("menu-02-top-field-test", "the top menu with field test selected", "the menu")],
        paragraphs: [
          "your channel list, in order. {green} tunes to one, in its own mode.",
          "the list isn't in the firmware: [write it as a text file](/projects/c62/channels), build it with chlist.py and [flash it](/projects/c62/flashing). without one this page is empty, and VFO mode still works.",
        ],
      },
      {
        id: "info",
        title: "info",
        screens: [shot("menu-10-info", "info page with version, battery, RSSI, heap and band", "info")],
        table: {
          columns: ["line", "shows"],
          rows: [
            ["top line", "the firmware's git commit. -dirty means uncommitted changes"],
            ["bat. voltage", "battery voltage"],
            ["bat. charge", "estimated charge, %"],
            ["RSSI", "signal strength here, dBm"],
            ["used heap", "memory in use, for bug reports"],
            ["band, VHF, UHF", "bands covered and their ranges"],
            ["hw version", "hardware revision"],
          ],
        },
      },
      {
        id: "field-test",
        title: "field test",
        screens: [
          shot("15-field-test", "field test top: lock, signal and cell", "signal and cell"),
          shot("15a-field-test-middle", "field test middle: tracking, clock and neighbours", "tracking and neighbours"),
          shot("15b-field-test-end", "field test end: last measurement", "last measurement"),
        ],
        paragraphs: [
          "what the TETRA receiver sees, like a TETRA radio's service screen. {up} / {down} scroll, {green} searches for the best signal, {red} goes back.",
        ],
        table: {
          columns: ["part", "shows"],
          rows: [
            ["signal", "lock, phase error (10 to 20% is clean, fails near 45%), dBm, carrier offset, resyncs, samples lost"],
            ["cell", "network (302-2013 for the TTC), colour code, location area and name, main carrier, load, air encryption"],
            ["tuned", "the frequency received if not the main carrier, and a followed call's carrier"],
            ["tracking", "what cell tracking is doing"],
            ["time", "the network's clock"],
            ["neighbours", "neighbour cells and their location areas"],
            ["measured", "the strongest carriers from the last search. the one in use is green with a *"],
          ],
        },
      },
      {
        id: "messages",
        title: "messages",
        screens: [
          shot("tetra-17b-messages", "messages: three, with senders, ages and text", "messages"),
          shot("tetra-17c-message", "one message in full, wrapped", "one in full"),
        ],
        paragraphs: [
          "the last 20 short messages (SDS) heard, newest first, until power off. {green} opens one in full, with who it was to and how many times it came; {up} / {down} go through them.",
        ],
      },
      {
        id: "saved-calls",
        title: "calls",
        screens: [
          shot("tetra-8-recent", "the calls list: recent and saved calls, the saved one with its length in green", "the calls list"),
          shot("tetra-8c-saved-detail", "a saved call in detail: Transit Control, 6053, 5 min ago, Saved 0:45", "a saved call in detail"),
        ],
        paragraphs: [
          "{0} in T mode (or Menu › Saved calls) lists calls heard since power on and saved calls, newest first. {green} opens one; there {green} plays a saved call, {#} holds its talkgroup, holding {green} twice deletes it.",
          "with Settings › TETRA › save calls on, calls with speech are kept as they came off the air (about 38 kB a minute), so they play back exactly as heard. about 13 minutes fit, up to 3 each, oldest dropped first, and they survive power off.",
          "during playback new calls are still decoded and logged, but only heard after it ends. alarm calls play at once.",
        ],
      },
    ],
  },
  {
    id: "settings",
    heading: "settings",
    paragraphs: [
      "radio settings and FM width, power and tones belong to the current frequency. everything else is radio-wide.",
    ],
    pages: [
      {
        id: "changing",
        title: "changing a value",
        paragraphs: [
          "pick a line with {up} / {down}, press {green}, change it with {up} / {down}, then {green} or {red} to finish. text like the callsign is typed on the number keys, like an old phone.",
          "modes: side key + {5} (or holding {5}) cycles FM, M17 and T (TETRA), landing on that mode's last channel or frequency. in FM, {red} switches between VFO (a frequency) and memory (your FM channels). in T, {red} searches for the best signal and holding {red} switches between the TETRA VFO and the TETRA channels.",
          "typing a frequency: in VFO mode just type it on the main screen. it tunes after the 7th digit; {green} tunes early, {red} cancels. a repeater shift the VFO had is kept. number keys act when you let go, so holding one only does its shortcut.",
          "in T mode the radio comes back on the last cell it was locked to after power off.",
        ],
      },
      {
        id: "display",
        title: "display",
        screens: [shot("menu-04-display", "display settings", "settings > display")],
        table: {
          columns: ["setting", "values", "starts at", "does"],
          rows: [
            ["brightness", "5 to 100, steps of 5", "100", "backlight. also side key + {7} / {8}"],
            ["timer", "off, 5 s to 1 h", "30 s", "how long the screen stays lit. TETRA calls keep it on"],
            ["battery icon", "on / off", "off", "an icon instead of the percentage"],
          ],
        },
      },
      {
        id: "radio",
        title: "radio",
        screens: [shot("menu-05-radio", "radio settings", "settings > radio")],
        table: {
          columns: ["setting", "values", "starts at", "does"],
          rows: [
            ["offset", "typed", "0", "repeater offset"],
            ["direction", "+ / -", "+", "transmit above or below receive"],
            ["step", "1, 5, 6.25, 10, 12.5, 15, 20, 25, 50, 100 kHz", "12.5 kHz", "VFO tuning step"],
          ],
        },
        note: "offset and direction only affect transmitting. T mode is receive only, and so are channel list channels unless they're an FM_CHANNEL with a transmit frequency.",
      },
      {
        id: "m17",
        title: "M17",
        screens: [shot("menu-06-m17", "M17 settings", "settings > M17")],
        table: {
          columns: ["setting", "values", "starts at", "does"],
          rows: [
            ["callsign", "up to 9 characters", "N0CALL", "your callsign"],
            ["meta txt", "text", "OpenRTX", "text sent with transmissions. 7 characters show, then a *"],
            ["CAN", "0 to 15", "0", "channel access number, like a tone"],
            ["CAN RX check", "on / off", "off", "only play matching CANs"],
          ],
        },
      },
      {
        id: "fm",
        title: "FM",
        screens: [shot("menu-07-fm", "FM settings", "settings > FM")],
        table: {
          columns: ["setting", "values", "starts at", "does"],
          rows: [
            ["squelch", "off, -123 to -61 dBm", "-110 dBm", "level that opens the speaker. also side key + {up} / {down}"],
            ["width", "12.5 / 25 kHz", "the channel's", "also side key + {4}"],
            ["power", "1, 2.5, 5 W", "5 W", "also side key + {6}"],
            ["tone mode", "none, encode, decode, both", "none", "encode sends the TX tone, decode waits for the RX tone. also side key + {1}"],
            ["TX tone", "off, CTCSS 67.0 to 254.1 Hz, DCS D023N to D754N and D023I to D754I", "off", "{green} opens the tone list: {*} / {#} jump groups, numbers jump to a tone (8 8 for 88.5, 0 2 3 for D023). picking one sets tone mode too. side key + {2} / {3} change both tones"],
            ["RX tone", "the same", "off", "the tone the squelch waits for"],
            ["talk permit", "off, beep, double, motorola, triple, melody, chime", "off", "a local tone on PTT telling you to talk. not transmitted"],
            ["roger beep", "off, classic, single, double, chirp, bloop, morse K, sweep, moto MDC", "off", "tones sent when you release PTT"],
            ["VOX", "off, 1 to 10", "off", "transmit by voice, 10 most sensitive. not while receiving, 3 minutes max"],
            ["VOX delay", "0.5, 1, 1.5, 2, 3 s", "1 s", "how long VOX keeps transmitting after you stop"],
            ["AI denoise RX", "off, 1 to 10", "off", "RNNoise on what you hear, 3 dB per level up to 30 dB. turns itself off if the processor can't keep up"],
            ["AI denoise TX", "off, 1 to 10", "off", "the same on your microphone"],
            ["# in TX", "DTMF #, 1750 Hz", "DTMF #", "what {#} sends while transmitting"],
            ["scan resume", "carrier, time, stop", "carrier", "after a signal: carrier resumes 2 s after it ends, time after 5 s, stop ends the scan"],
          ],
        },
        note: "on a memory channel, width, power and tones last until you leave it. to keep them, put them in the channel list with FM_CHANNEL.",
      },
      {
        id: "memory",
        title: "memory",
        table: {
          columns: ["line", "does"],
          rows: [
            ["slot", "pick a slot, M1 to M200"],
            ["save here", "saves the current channel to the slot, named after its frequency if unnamed"],
            ["rename", "type a name, {green} to keep"],
            ["delete", "{green} twice clears the slot"],
          ],
        },
        note: "FM channels saved on the radio. memory mode lists them after the channel list's channels. to edit one, select it, change it and save to the same slot. they survive new firmware, a new channel list and default settings.",
      },
      {
        id: "tetra",
        title: "TETRA",
        screens: [shot("menu-08b-tetra", "the first six TETRA settings, all on", "settings > TETRA")],
        table: {
          columns: ["setting", "on (default)", "off"],
          rows: [
            ["follow calls", "follows a call to whichever carrier it's on, then comes back", "stays on the main carrier; calls elsewhere show but aren't heard"],
            ["late join", "after a call, joins one still going on another carrier (filtered talkgroups only)", "only follows calls that start while free"],
            ["cell tracking", "moves to a stronger cell when the signal fades, searches when it's lost", "stays put. holding {0} still searches once"],
            ["alarm beep", "alarm calls turn the screen red and beep three times", "red screen only"],
            ["keep filter", "starts with your last talkgroup filter", "starts at TG All"],
            ["last call", "line 1 shows the last call and how long ago", "line 1 stays empty except for messages"],
            ["save calls (off at first)", "keeps calls for Menu › Saved calls: all, marked (TF_SAVE) or filter. alarm calls always", "nothing kept; P2 replay still works"],
            ["freq. correct", "tunes for the best decode (about 1.6 kHz off, plus crystal error), found within about 20 s and remembered", "tunes exactly to the channel"],
          ],
        },
        note: "{up} turns a setting on, {down} off. alarm talkgroups are marked TF_ALARM in the channel list. TF_PRIORITY(n), 1 to 15, ranks talkgroups for following: higher wins, and the radio waits 10 s after one before following a lower one.",
      },
      {
        id: "accessibility",
        title: "accessibility",
        screens: [shot("menu-08-accessibility", "accessibility settings", "settings > accessibility")],
        table: {
          columns: ["setting", "values", "starts at", "does"],
          rows: [
            ["macro latch", "on / off", "on", "holding the side key alone latches shortcut mode"],
            ["voice", "off, beep, 1 to 3", "off", "spoken prompts"],
            ["phonetic", "on / off", "off", "letters as alpha, bravo"],
          ],
        },
      },
      {
        id: "defaults",
        title: "default settings",
        screens: [shot("menu-09-reset", "reset to defaults confirmation", "settings > default settings")],
        paragraphs: [
          "resets every setting and puts the VFO on 430.000 MHz in M17. {green} twice to reset, {red} to cancel. the channel list isn't touched.",
        ],
      },
    ],
  },
  {
    id: "shortcuts",
    heading: "shortcuts",
    paragraphs: [
      "hold the side key and press a number. in memory mode, holding the number alone works too.",
    ],
    pages: [
      {
        id: "side-key",
        title: "side key +",
        screens: [shot("menu-12-shortcuts", "the shortcut overlay", "while the side key is held")],
        table: {
          columns: ["key", "does"],
          rows: [
            ["{1}", "FM: tone mode"],
            ["{2} {3}", "FM: tone down / up"],
            ["{4}", "FM: 12.5 or 25 kHz"],
            ["{5}", "mode: FM, M17, T"],
            ["{6}", "transmit power"],
            ["{7} {8}", "brightness down / up"],
            ["{9}", "keypad lock"],
            ["{0}", "FM: spectrum view. other modes: send the TETRA log over the cable"],
          ],
        },
      },
      {
        id: "t-mode",
        title: "in T mode",
        table: {
          columns: ["key", "press", "hold"],
          rows: [
            ["{#}", "next talkgroup filter", "hold the current call's talkgroup"],
            ["{*}", "previous talkgroup filter", "line 1: last call or signal figures"],
            ["{0}", "calls list", "search for the best signal"],
            ["{red}", "search for the best signal", "TETRA VFO or channels"],
            ["P2", "replay the last call; again: the one before", "stop the replay"],
          ],
        },
      },
      {
        id: "fm-keys",
        title: "in FM",
        table: {
          columns: ["key", "press", "hold"],
          rows: [
            ["{0} to {9}, {*}, {#}", "while transmitting: DTMF tones ({#} can send 1750 Hz instead)", ""],
            ["P2", "replay the last transmission; again: the one before", "stop the replay"],
            ["{*}", "", "fast copy"],
            ["{0}", "", "scan"],
            ["side key + {0}", "spectrum view", ""],
          ],
        },
      },
    ],
  },
];
