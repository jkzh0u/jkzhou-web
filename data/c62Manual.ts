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
            ["{green} top left", "enter", "open the menu, open a page, start or finish changing a value"],
            ["{red} top right", "esc", "back one page, or cancel a change"],
            ["{up} {down} round key", "up / down", "move the selection, or change the value being edited"],
            ["{side} below the PTT", "side key", "held with a number: a shortcut"],
            ["{knob}", "power / volume", "wait 5 s after changing a setting before turning off. the volume is set in hardware, so the screen has no volume bar"],
            ["P1", "torch", "turns the white light on top on and off, on any screen, even with the display asleep"],
          ],
        },
      },
      {
        id: "changing",
        title: "changing a value",
        paragraphs: [
          "on every settings page: pick the line with {up} / {down}, press {green}, then {up} / {down} change it. {green} or {red} finishes. text like the callsign is typed on the number keys, like an old phone.",
          "in FM, {red} on the main screen switches between VFO mode (a frequency) and memory mode (your channel list), FM channels only. in T mode {red} searches for the best signal, and holding {red} switches between the TETRA VFO and the TETRA channels. each mode keeps its own VFO, so {red} never lands you in the other mode's channels. side key + {5} (or holding {5}) cycles FM, M17 and T (TETRA), and takes you to that mode's last channel or frequency, not the one you're on.",
          "number keys in VFO mode act when you let go, so holding one does only its shortcut (holding {5} changes mode without typing anything).",
          "in T mode the radio remembers the cell it was last locked to: switched off on a ride, it comes back on the last station's cell. the keypad is lit while the screen is.",
          "typing a frequency in VFO mode happens right on the main screen: the big frequency turns into dashes and fills in as you press numbers. after the 7th digit it tunes there; {green} tunes early, {red} cancels. there's no separate transmit frequency to type: a repeater shift the VFO had is kept.",
          "at power on the screen says C62 TETRA and the radio plays the four rising notes of a MOTOTRBO radio.",
        ],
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
          "line 1 shows what's in effect: width, tones (TSQ when both ways use one tone), the repeater shift in amber and the power, or RX only. the channel or frequency turns green when the squelch opens and red when transmitting.",
          "in VFO mode the frequency shows like on a motorola: 462.662 big, the last two digits small.",
          "the meter is SIG with an amber tick where the squelch opens, and SQL, which becomes MIC while transmitting. FM channels can carry their tones, width and repeater shift in the [channel list](/projects/c62/channels) with FM_CHANNEL.",
          "fast copy: hold {*} and key another radio right next to the C62. it reads the frequency, then the CTCSS tone or DCS code, and {green} copies them into the VFO, like the quansheng UV-K5 does. it only hears a radio a metre or so away.",
          "scan: hold {0}. in memory mode it goes through the FM channels, in VFO mode it steps through the band, about 10 a second, and stops where the squelch opens (so set the squelch above off). {up} / {down} turn it around, any other key stops it there. what it does after a signal is the scan resume setting.",
          "spectrum view: side key + {0} shows the signal strength across a band, like the UV-K5 spectrum mod. {up} / {down} move it, {*} / {#} zoom from 200 kHz to 20 MHz wide, {green} tunes the VFO to the strongest signal. nothing is heard while it's open.",
          "instant replay: the radio keeps the last 30 s received, FM and TETRA, as separate transmissions. P2 plays the last one again, P2 while it plays goes back one more, holding P2 stops. anything new coming in cuts it off.",
          "DTMF: while transmitting in FM, hold {0} to {9}, {*} or {#} to send its DTMF tones, for repeater control or EchoLink and IRLP nodes. the keys sent show on the screen.",
          "FM radio: Menu › FM radio plays broadcast FM (87.5 to 108 MHz) on the C62's second receiver chip. {up} / {down} tune, held they seek; type a frequency on the numbers (9 8 1 for 98.1), hold a number to save the station there, {*} / {#} go through the saved ones. your FM channel keeps listening: when someone talks there the music goes quiet and you hear them, and PTT transmits as usual.",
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
          "laid out like FM. line 1 shows the mode, the CAN, who you're calling (blue) and the power. the frequency or channel is big; while a call comes in the caller's callsign takes its place in green, with who it's to and the reflector below, or the text they send scrolling. it turns red while you transmit.",
          "{#} edits who you call: type the callsign, {green} sets it, {red} cancels. the meter is SIG, and MIC while transmitting.",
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
          "every channel in your channel list, in order. {green} tunes to one, and each channel brings its own mode.",
          "the list isn't part of the firmware: you [write it as a text file](/projects/c62/channels), build it with chlist.py and [flash it](/projects/c62/flashing) next to the firmware. with no list, this page is empty and VFO mode still works.",
        ],
      },
      {
        id: "info",
        title: "info",
        screens: [shot("menu-10-info", "info page with version, battery, RSSI, heap and band", "info")],
        table: {
          columns: ["line", "shows"],
          rows: [
            ["top line", "the git commit the firmware was built from. -dirty means it had uncommitted changes"],
            ["bat. voltage", "battery voltage"],
            ["bat. charge", "estimated charge, in %"],
            ["RSSI", "signal strength on the current frequency, in dBm"],
            ["used heap", "memory in use, for bug reports"],
            ["band, VHF, UHF", "the bands the radio covers and their ranges"],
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
          "what the TETRA receiver knows right now, like the service screen on a real TETRA radio. {up} / {down} scroll, {green} searches for the best signal (same as holding {0}), {red} goes back.",
        ],
        table: {
          columns: ["part", "shows"],
          rows: [
            ["signal", "lock, phase error (10 to 20% is clean, decoding fails near 45%), dBm, carrier offset, resyncs, samples lost"],
            ["cell", "network (e.g. 302-2013 for the TTC), colour code, location area and its name, main carrier, load, air encryption"],
            ["tuned", "the frequency received if it isn't the main carrier, and the carrier of a call being followed"],
            ["tracking", "what cell tracking is doing: on the cell, checking neighbours, measuring, trying a carrier, waiting"],
            ["time", "the network's clock"],
            ["neighbours", "the cells this one broadcasts as neighbours, with their location areas"],
            ["measured", "the strongest carriers from the last search and their levels. the one being received is green with a *"],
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
          "Menu › Messages keeps the last 20 short messages (SDS) heard, text and status, newest first: who sent it, how long ago and the start of the text. {green} shows one in full, with who it was to and how many times it came. {up} / {down} go through them, {red} goes back. they're kept until the radio is turned off.",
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
          "with Settings › TETRA › save calls on, every TETRA call heard with speech is kept on the radio: the talkgroup, who talked, when (\"5 min ago\" for today's, else the date and time from the network's clock), and the speech itself, still coded as it came off the air (about 38 kB a minute), so it plays back sounding exactly as it did live.",
          "{0} in T mode (or Menu › Saved calls) opens one list of the calls heard since power on and the calls saved, newest first: the talkgroup, a saved call's length in green, then when and who talked. {green} shows a call in detail: who talked, how often and when, and whether it's saved. there {green} plays a saved call (again: stops), {#} holds its talkgroup, holding {green} twice deletes the recording, {red} goes back.",
          "while a saved call or the instant replay plays, a call coming in is still decoded, logged and shown, just not heard until it ends; an alarm call is heard at once. about 13 minutes of calls fit, up to 3 minutes each; when it's full the oldest make room. they stay through power off.",
        ],
      },
    ],
  },
  {
    id: "settings",
    heading: "settings",
    paragraphs: [
      "radio settings, and FM width, power and tones, belong to the frequency you're on. everything else is saved for the whole radio.",
    ],
    pages: [
      {
        id: "display",
        title: "display",
        screens: [shot("menu-04-display", "display settings", "settings > display")],
        table: {
          columns: ["setting", "values", "starts at", "does"],
          rows: [
            ["brightness", "5 to 100, steps of 5", "100", "backlight level. also side key + {7} / {8}"],
            ["timer", "off, 5 s to 1 h", "30 s", "how long the screen stays lit after a key. a TETRA call keeps it on until it ends"],
            ["battery icon", "on / off", "off", "a battery icon in the top bar instead of the percentage"],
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
            ["offset", "typed", "0", "repeater offset between receive and transmit"],
            ["direction", "+ / -", "+", "whether transmit is above or below receive"],
            ["step", "1, 5, 6.25, 10, 12.5, 15, 20, 25, 50, 100 kHz", "12.5 kHz", "how far {up} / {down} move the frequency in VFO mode"],
          ],
        },
        note: "offset and direction only matter for transmitting. T mode is receive only, and so are channel list channels unless they're an FM_CHANNEL with a transmit frequency.",
      },
      {
        id: "m17",
        title: "M17",
        screens: [shot("menu-06-m17", "M17 settings", "settings > M17")],
        table: {
          columns: ["setting", "values", "starts at", "does"],
          rows: [
            ["callsign", "up to 9 characters", "N0CALL", "your callsign, sent in M17 transmissions"],
            ["meta txt", "text", "OpenRTX", "a short text sent with transmissions. 7 characters show, then a *"],
            ["CAN", "0 to 15", "0", "channel access number, M17's version of a tone"],
            ["CAN RX check", "on / off", "off", "only play transmissions with the same CAN"],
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
            ["squelch", "off, -123 to -61 dBm", "-110 dBm", "the signal level that opens the speaker. a radio setting, saved. also side key + {up} / {down}"],
            ["width", "12.5 / 25 kHz", "the channel's", "narrow for most repeaters today. also side key + {4}"],
            ["power", "1, 2.5, 5 W", "5 W", "transmit power. also side key + {6}"],
            ["tone mode", "none, encode, decode, both", "none", "encode sends the TX tone, decode only opens the speaker for the RX tone. also side key + {1}"],
            ["TX tone", "off, CTCSS 67.0 to 254.1 Hz, then DCS D023N to D754N and D023I to D754I", "off", "the tone sent. {green} opens a list of every tone: {up} / {down} move, {*} / {#} jump between groups, numbers jump to a tone (8 8 for 88.5, 0 2 3 for D023), {green} picks. picking a tone or off sets tone mode too. side key + {2} / {3} change both tones"],
            ["RX tone", "the same", "off", "the tone the squelch waits for, picked from the same list. a DCS code opens it normal or inverted"],
            ["talk permit", "off, beep, double, motorola, triple, melody, chime", "off", "a tone in your own speaker when you press PTT, telling you to talk. motorola is motorola's trunking talk permit. not transmitted. saved"],
            ["roger beep", "off, classic, single, double, chirp, bloop, morse K, sweep, moto MDC", "off", "tones when you let go of PTT, so others know you're done. morse K is dah dit dah (\"over\"), moto MDC sounds like a motorola data burst. saved"],
            ["VOX", "off, 1 to 10", "off", "transmit while you talk, without PTT. 10 is the most sensitive. not while receiving, at most 3 minutes at a time. VOX shows at the top left. saved"],
            ["VOX delay", "0.5, 1, 1.5, 2, 3 s", "1 s", "how long VOX keeps transmitting after you stop talking. saved"],
            ["AI denoise RX", "off, 1 to 10", "off", "AI noise reduction (RNNoise, a small neural network) on what you hear: noise down 3 dB per level, up to 30 dB. AI shows at the top left. the radio shows the processor time it takes, and turns it off by itself if it can't keep up. saved"],
            ["AI denoise TX", "off, 1 to 10", "off", "the same for your microphone, before it's transmitted. saved"],
            ["# in TX", "DTMF #, 1750 Hz", "DTMF #", "what {#} sends while you transmit: DTMF #, or the 1750 Hz burst some repeaters need to open. saved"],
            ["scan resume", "carrier, time, stop", "carrier", "after scan stops on a signal: carrier goes on 2 s after it ends, time after 5 s, stop ends the scan. saved"],
          ],
        },
        note: "width, power and tones belong to the channel you're on. on a memory channel they last until you leave it, since the channel list is read only: put them in the list with FM_CHANNEL to keep them.",
      },
      {
        id: "memory",
        title: "memory",
        table: {
          columns: ["line", "does"],
          rows: [
            ["slot", "{green}, then {up} / {down} pick a slot, M1 to M200. it shows the channel's name, or empty"],
            ["save here", "{green} saves the channel in use (the VFO, or a memory channel with your changes) to the slot. without a name it's named after its frequency"],
            ["rename", "{green}, type the name on the keypad, {green} to keep it"],
            ["delete", "{green} twice clears the slot"],
          ],
        },
        note: "FM channels saved on the radio, like a quansheng. memory mode shows them after the channel list's channels, in slot order. to change one, select it, change it, and save it to the same slot. they survive a new firmware, a new channel list and default settings.",
      },
      {
        id: "tetra",
        title: "TETRA",
        screens: [shot("menu-08b-tetra", "the first six TETRA settings, all on", "settings > TETRA")],
        table: {
          columns: ["setting", "on (default)", "off"],
          rows: [
            ["follow calls", "retunes to whichever carrier the network moves a call to, then comes back", "stays on the main carrier: calls elsewhere show but aren't heard"],
            ["late join", "when a call ends, joins a call still going on on another carrier that started while the first one played. once per call, and only talkgroups the filter lets through", "only calls whose start the radio sees while free are followed"],
            ["cell tracking", "moves to a stronger cell when the signal gets weak, searches when it's lost", "stays on the channel you picked. holding {0} still searches once"],
            ["alarm beep", "an alarm talkgroup call turns the screen red and beeps three times", "red screen only"],
            ["keep filter", "starts with the talkgroup filter you last picked", "starts at TG All"],
            ["last call", "line 1 shows the last call heard and how long ago, like Transit Control 25s ago", "line 1 stays empty. short messages still show there, and holding {*} still shows the signal figures"],
            ["save calls (off at first)", "which calls are kept, to play in Menu › Saved calls: all, marked (talkgroups with TF_SAVE in the channel list) or filter (what the talkgroup filter lets through). alarm calls always", "nothing is kept; P2 still replays the last 30 s"],
            ["freq. correct", "tunes itself so the signal decodes best: the C62 decodes best about 1.6 kHz off the channel frequency, plus its crystal error. found within about 20 s and kept across channel changes. remembered at power off, so the radio starts corrected even on a weak signal. if a strong signal stops decoding for 8 s, it goes back to the remembered correction, then to none", "tunes exactly to the channel frequency"],
          ],
        },
        note: "here {up} turns a setting on and {down} turns it off. keep filter remembers the filter, not a held talkgroup. alarm talkgroups are the ones marked TF_ALARM in the channel list. talkgroups with TF_PRIORITY(n), 1 to 15, come first when following calls: a higher number takes over, and the radio waits 10 s after one before following a lower one elsewhere.",
      },
      {
        id: "accessibility",
        title: "accessibility",
        screens: [shot("menu-08-accessibility", "accessibility settings", "settings > accessibility")],
        table: {
          columns: ["setting", "values", "starts at", "does"],
          rows: [
            ["macro latch", "on / off", "on", "holding the side key on its own latches shortcut mode until you press it again"],
            ["voice", "off, beep, 1 to 3", "off", "spoken prompts for menus and values"],
            ["phonetic", "on / off", "off", "spell letters as alpha, bravo in voice prompts"],
          ],
        },
      },
      {
        id: "defaults",
        title: "default settings",
        screens: [shot("menu-09-reset", "reset to defaults confirmation", "settings > default settings")],
        paragraphs: [
          "puts every setting back, including the TETRA ones, and the VFO back to 430.000 MHz in M17. press {green} once to arm it and again to reset. {red} cancels. your channel list isn't touched.",
        ],
      },
    ],
  },
  {
    id: "shortcuts",
    heading: "shortcuts",
    paragraphs: [
      "hold the side key and press a number. in memory mode, holding the number on its own does the same.",
    ],
    pages: [
      {
        id: "side-key",
        title: "side key +",
        screens: [shot("menu-12-shortcuts", "the shortcut overlay", "while the side key is held")],
        table: {
          columns: ["key", "does"],
          rows: [
            ["{1}", "FM: tone off, encode, decode, both"],
            ["{2} {3}", "FM: tone down / up"],
            ["{4}", "FM: bandwidth 12.5 or 25 kHz"],
            ["{5}", "mode: FM, M17, T"],
            ["{6}", "transmit power"],
            ["{7} {8}", "brightness down / up"],
            ["{9}", "lock or unlock the keypad"],
            ["{0}", "FM: the spectrum view. other modes: send the TETRA log the radio kept over the cable"],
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
            ["{*}", "previous talkgroup filter", "switch line 1 between the last call and signal figures"],
            ["{0}", "the calls list, heard and saved", "search for the best signal"],
            ["{red}", "search for the best signal", "switch between the TETRA VFO and the TETRA channels"],
            ["P2", "instant replay of the last call heard; again: the one before", "stop the replay"],
          ],
        },
      },
      {
        id: "fm-keys",
        title: "in FM",
        table: {
          columns: ["key", "press", "hold"],
          rows: [
            ["{0} to {9}, {*}, {#}", "while transmitting: their DTMF tones, for repeater control. {#} can send the 1750 Hz burst instead (Settings › FM › # in TX)", ""],
            ["P2", "instant replay of the last transmission heard; again: the one before", "stop the replay"],
            ["{*}", "", "fast copy: read a radio keyed next to this one, {green} copies it to the VFO"],
            ["{0}", "", "scan: memory channels, or the band in VFO mode"],
            ["side key + {0}", "spectrum view", ""],
          ],
        },
      },
    ],
  },
  {
    id: "saving",
    heading: "what's saved",
    paragraphs: [
      "settings are written to flash 5 s after your last change: turning off sooner loses that change.",
    ],
    pages: [
      {
        id: "kept",
        title: "after power off",
        table: {
          columns: ["what", "kept?"],
          rows: [
            ["menu settings", "yes"],
            ["frequency and mode", "yes, in VFO mode, so a TETRA cell starts receiving again by itself"],
            ["talkgroup filter", "yes, with keep filter on"],
            ["held talkgroup", "no"],
            ["memory mode and channel number", "no"],
            ["calls heard and the log", "no (saved calls are). send the log with side key + {0} first"],
            ["saved calls", "yes, about 13 minutes of them, the oldest making room"],
            ["channel list", "always: it's flashed separately and the radio never writes to it"],
          ],
        },
      },
    ],
  },
];
