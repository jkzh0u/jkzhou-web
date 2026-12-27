// The C62 firmware's menus and settings, shown at /projects/c62/manual.
// Taken from the firmware's UI code (Super62, c62/stable branch).
// In text, {name} is drawn as a key, e.g. {green} or {0}.

export type ManualTable = {
  columns: string[];
  rows: string[][];
};

export type ManualPage = {
  id: string;
  title: string;
  /** A string is a paragraph; { code } is a block of code */
  paragraphs?: (string | { code: string })[];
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

export const manual: ManualSection[] = [
  {
    id: "basics",
    heading: "the keys",
    pages: [
      {
        id: "keys",
        title: "keys",
        table: {
          columns: ["key", "what it does"],
          rows: [
            ["{green} top left", "open the menu. confirm."],
            ["{red} top right", "back or cancel. on the main screen: switch between VFO and memory mode. hold: scan. Menu › Settings › Custom Keys gives it other actions."],
            ["{up} {down} round key", "up and down: step the frequency, change channel or scroll. hold, in memory mode: go from zone to zone."],
            ["P1", "opens the zones list to pick one. hold: torch on or off, even with the screen asleep. Menu › Settings › Custom Keys gives P1 a short and a long press, each any action."],
            ["P2", "replay the last transmission. press again for the one before. hold: talkgroup hold. Menu › Settings › Custom Keys gives P2 a short and a long press, each any action."],
            ["{side} below the PTT", "hold it and press a number for a shortcut."],
          ],
        },
      },
      {
        id: "shortcuts",
        title: "shortcuts: side key + number",
        paragraphs: ["you can also long-press the number on its own."],
        table: {
          columns: ["key", "what it does"],
          rows: [
            ["{5}", "change mode: FM → M17 → T (TETRA) → D (DMR) → N (NXDN) → P (P25) → S (D-STAR) → Y (YSF) → R (dPMR)"],
            ["{6}", "transmit power"],
            ["{7} / {8}", "brightness down / up"],
            ["{9}", "lock or unlock the keypad"],
            ["{1} / {2} / {3}", "FM: tone on/off, tone down, tone up"],
            ["{4}", "FM: 12.5 kHz, 25 kHz or AM. D: the timeslot"],
          ],
        },
      },
      {
        id: "settings",
        title: "settings",
        paragraphs: [
          "Menu › Settings is grouped by what you're changing. each page opens on the row you left it on.",
          "a setting with more than three choices opens a list: {up} / {down} to move, {green} to pick, {red} to leave it as it was. talk permit, roger beep and boot sound play the choice under the cursor, quietly.",
          "Custom Keys starts with a key map: what every key does on the main screen, for the mode you're in.",
        ],
        table: {
          columns: ["page", "what's on it"],
          rows: [
            ["General", "callsign, D-STAR repeater and D-STAR to (see [D-STAR](#dstar)), boot message (a line of your own under the splash), step (1 to 100 kHz, 7.5 kHz included), mode change (the VFO keeps its frequency when you change mode, or each mode goes back to its own), low battery warning (at that charge, four loud tones and a note; 0 off), the modes on or off"],
            ["Display", "brightness, contrast, timers, keypad light, language (English, Español, Français, 简体中文, 繁體中文; all but English need `lang.bin`, see [flashing](/projects/c62/flashing)). voice prompts stay as they are"],
            ["Sound", "speaker boost, boot sound (Motorola, Arpeggio, Data burst, Three beeps, Beep, Off), key beep, talk permit, roger beep, scrambler, voice squelch, voice, phonetic"],
            ["Custom Keys", "key map, P1 short and long, P2 short and long, red short and long (replay, monitor, reverse, scan, dual-watch, power, key lock, spectrum, torch, TG hold, dual-watch a/b, step size, zones, keep freq, chan/VFO, TETRA finder, tone scan, skip in scan, nothing; monitor and reverse last while held), macro latch, auto lock (seconds without a key, 0 off)"],
            ["Transmit", "transmit (off: never, in any mode), offset, direction, mic gain (your voice, in every mode: normal, or -12 to +12 dB in 3 dB steps), talk permit, roger beep, VOX, VOX delay, TX timeout (30 s to 5 min: transmit stops with four loud tones, let go of PTT to key up again), busy lockout (off, or on: PTT does nothing while someone else is on the channel)"],
            ["Scan", "resume, modes, scan from / to / step, skipped channels, dual-watch, watch freq"],
            ["the modes", "TETRA, M17, FM, DMR, NXDN, P25, dPMR"],
            ["System", "time and date, GPS, default settings"],
          ],
        },
        note: "monitor opens the squelch while the key is held. reverse listens on the transmit frequency while held. turn mic gain up if others hear you too quietly, down if you sound distorted. the [console](/projects/c62/listen) can [back up the settings](#settings-backup).",
      },
      {
        id: "frequency",
        title: "frequency or channel",
        paragraphs: [
          "VFO mode: type a frequency on the keypad. it tunes after the 7th digit, or press {green} to tune sooner. a frequency can't start with {0}: that key opens the call history.",
          "memory mode: type a channel number. it jumps after 2 seconds, or press {green}.",
          "Menu › Channels lists every channel on your [channel list](/projects/c62/channels). picking one switches to its mode.",
        ],
      },
    ],
  },
  {
    id: "modes",
    heading: "modes",
    pages: [
      {
        id: "fm-screen",
        title: "FM",
        paragraphs: [
          "ordinary analog radio, such as GMRS, ham repeaters and simplex.",
          "{red} switches between VFO and your FM channels.",
          "{0} opens the call history: what was heard, newest first. in memory mode, once you've typed a first digit, {0} is a digit, so you can still go to channel 10.",
          "long {0} scans: your channels in memory mode, or the band you're in in VFO mode (18 to 137, 137 to 174, 174 to 400, 400 to 480 or 480 to 600 MHz). set the squelch above off first, or it stops on the first channel. {up} / {down} change direction, PTT talks on the channel it stopped on, and any other key stops it.",
          "to skip a channel, press {#} when a memory scan stops on it. the scan goes on and passes over it from then on, even after you turn the radio off. the key action skip in scan does the same on any memory channel, and pressing it again puts the channel back. Menu › Settings › Scan › Skipped channels shows how many there are (48 at most), and {green} there clears them all.",
          "long {*} is fast copy: key up another radio right next to this one. the C62 shows its frequency and tone, and {green} keeps them. it works in D, N and P too.",
          "Menu › Settings › FM › Tone scan finds the tone or code a station sends, and {green} sets it.",
          "side key + {0} opens the spectrum view: the band around you as bars, with a colour waterfall of the last sweeps under them, newest on top. a short burst, like a DMR radio keying up, stays visible there after the bars drop.",
          "the frequency (the channel name in memory mode) turns green when the squelch opens and red while you transmit. line 1 shows the bandwidth, tones, repeater shift and power. Receiving S9 under the frequency shows signal strength while the squelch is open.",
          "SIG is the signal, with an amber tick where the squelch opens. SQL is your squelch setting, and shows MIC while you transmit.",
        ],
      },
      {
        id: "dual-watch",
        title: "dual-watch and range scan",
        paragraphs: [
          "dual-watch listens to a second frequency while you stay on your channel. every 2 seconds the radio looks at the watch frequency for a quarter of a second. if something is there, it stays and plays it, and PTT answers on that frequency. 2 seconds after it goes quiet, it goes back to your channel. the screen shows DW at the top, and Watch with the frequency while it's there.",
          "it works in FM, in VFO and memory mode. it doesn't look while your own channel is receiving, while you transmit, scan or are in a menu. you'll hear a short gap on your channel each time it looks.",
          "range scan limits the VFO scan (long {0} in VFO mode) to the frequencies you set, in the step you choose.",
        ],
        table: {
          columns: ["setting", "Menu › Settings › Scan"],
          rows: [
            ["Dual-Watch", "on or off"],
            ["Watch freq", "the second frequency. {green}, then type it without the point (4625625 is 462.5625 MHz), or {up} / {down} from the one you're on. {0} clears it"],
            ["Scan from / Scan to", "the range the VFO scan covers, both ends in the same band. not set: the band's start or end"],
            ["Scan step", "the VFO step, or 1 to 100 kHz"],
          ],
        },
        note: "the [console](/projects/c62/listen) has these in its settings, with the frequencies in MHz.",
      },
      {
        id: "channel-edit",
        title: "programming: editing your list on the radio",
        paragraphs: [
          "Menu › Programming changes the [channel list](/projects/c62/channels) you flashed, on the radio itself: channels, zones and contacts.",
          "Channels lists the modes, then that mode's channels. {green} on one offers edit, add, delete ({green} twice) and move up or down. in the form, type numbers straight away: 44600625 is 446.00625 MHz. the Zones row picks the zones it's in.",
          "Zones makes, renames and deletes zones, and adds or takes out their channels. Contacts holds the names for DMR, TETRA talkgroups (GSSI) and radios (ISSI), NXDN and P25. NXDN and P25 names can only be renamed.",
          "to bring FM channels over from CHIRP, export them there as a CSV file and pick import chirp csv in the [channel editor](/projects/c62/listen#channels). it shows what it will add and lists, by row, anything your radio can't hold, then adds the channels to the end or in place of your FM ones, in a zone if you like. undo takes them out again. save chirp csv goes the other way, with the FM and AM channels.",
          "Save list writes your changes and restarts the radio, about 2 seconds. Restore flashed list goes back to the list you flashed. flashing a different list drops the changes made on the radio.",
        ],
      },
      {
        id: "tetra-screen",
        title: "T: TETRA (receive only)",
        paragraphs: [
          "listens to TETRA networks, such as the TTC's. tune to any cell of the network and the radio finds the best one by itself as you move around.",
          "while listening, the screen shows the location you're receiving, the frequency, and the last call heard.",
          "during a call it shows, from the top: the talkgroup, large. who is talking. where (the cell's location). talk time, or a lock and Encrypted (named, but not played).",
          "bars at the bottom: SIG is signal strength. DEC is how cleanly it decodes. green is good. when DEC is red, audio breaks up even if SIG looks fine.",
          "Menu › TETRA finder looks for networks: nearby, in a range you type, or on all the TETRA bands.",
          "an alarm call turns the screen red and beeps 3 times. the green LED on top is lit while the radio is locked to a cell.",
        ],
        table: {
          columns: ["key", "short press", "long press"],
          rows: [
            ["{#}", "next talkgroup filter", "hold this talkgroup: only its calls play. again to release."],
            ["{*}", "previous talkgroup filter", "switch line 1 between the last call and the signal figures"],
            ["{0}", "recent and saved calls", "search for the best signal now"],
            ["{red}", "during a call, stop it (its talkgroup stays quiet until it ends). otherwise close a message or notice on the screen, or with none, switch between VFO and your channels", "search for the best signal now"],
          ],
        },
      },
      {
        id: "m17-screen",
        title: "M17",
        paragraphs: [
          "the open digital ham mode, built in from OpenRTX. calls show the caller's callsign. set your callsign in Menu › Settings › General (D-STAR and YSF send it too) and press {#} on the main screen to type who you call ({#} again for everyone).",
        ],
      },
    ],
  },
  {
    id: "dmr",
    heading: "D: DMR",
    pages: [
      {
        id: "dmr-screen",
        title: "overview",
        paragraphs: [
          "receives DMR, on amateur repeaters and business and public-service radios. you see who is calling whom.",
          "the released firmware plays DMR voice and transmits: see [transmitting](#dmr-tx) below. the voice codec is patented, so whether you may use it where you live is up to you.",
          "while listening: grey listening means no DMR heard yet. once something's heard, line 1 shows the last call and how long ago, plus the colour code (CC) in green. in VFO mode, each timeslot's state shows below the frequency: TS1 call, TS2 idle.",
          "during a call: the talkgroup (TG 3020) or the radio being called (To 3027001), large, in blue. the ID of the radio talking. timeslot, colour code, and late if you joined after the call started. talk time, or Encrypted in orange, or Emergency in red.",
          "calls you join halfway are still named within about half a second. a finished call stays on screen for 3 seconds.",
        ],
        table: {
          columns: ["key", "does"],
          rows: [
            ["{#}", "show both timeslots, only TS1, or only TS2"],
            ["{*}", "show only the colour code being heard, or any again"],
            ["{0}", "call history"],
            ["{red}", "stop the call you're hearing"],
            ["long {*}", "fast copy: key up a radio next to this one, and {green} puts its frequency, colour code and talkgroup in the DMR VFO"],
          ],
        },
        note: "filters that are hiding calls show in yellow, top left. to set them from the menu: Menu › Settings › DMR.",
      },
      {
        id: "dmr-talkgroups",
        title: "talkgroups and names",
        paragraphs: [
          "every DMR call goes to a talkgroup (a number like TG 3020, which everyone on it hears) or to one radio. every radio has its own ID.",
          "to see names instead of numbers, add them to your channel list with DMR_ID. one line per talkgroup or radio, then build and flash the list again:",
          { code: "DMR_ID(3020, \"Ontario\")\nDMR_ID(3021234, \"Bob\")" },
          "names show on the main screen, in the call history and in recent calls. numbers without a name show as numbers.",
          "many radios also send their own name or callsign with each call (the talker alias). when one does, the C62 shows it after from, in place of the number, a second or two into the call.",
        ],
      },
      {
        id: "contacts",
        title: "contacts: picking the talkgroup to call",
        paragraphs: [
          "Menu › Contacts lists the talkgroups in your channel list for the mode you're in: DMR_ID names in D, NXDN names in N, P25_TG names in P. the one you call now is marked >.",
          "{green} on one makes it the talkgroup you transmit to in that mode, the same as setting Talkgroup in Menu › Settings.",
        ],
      },
      {
        id: "dmr-rx",
        title: "listening",
        paragraphs: [
          "add the channel to your [channel list](/projects/c62/channels), with the repeater's output frequency. or tune it in VFO and switch to D with side key + {5}.",
          { code: "CPS_CHANNEL(\"DMR Rptr\", 443850000, OPMODE_DMR)" },
          "you'll see every talkgroup on the frequency. to narrow it down, {#} shows one timeslot, {*} locks onto the colour code you're hearing, and the same filters are in Menu › Settings › DMR as RX timeslot and RX colour code.",
          "a radio talking directly to another (simplex, no repeater) has no timeslot, and always shows.",
        ],
      },
      {
        id: "dmr-tx",
        title: "transmitting",
        paragraphs: [
          "it talks radio to radio (simplex), not through a repeater, and always to a talkgroup. it's been tested with a commercial DMR radio, which decodes it.",
          "PTT transmits on the VFO or on a DMR_CHANNEL from your channel list. CPS_CHANNEL channels, and a DMR_CHANNEL ending in RX_ONLY, are receive only.",
          { code: "DMR_CHANNEL(\"DMR Simplex\", 441000000, \"\")\nDMR_CHANNEL(\"Mall security\", 461287500, \"\", RX_ONLY)" },
          "set it up in Menu › Settings › DMR:",
        ],
        table: {
          columns: ["setting", "what to set"],
          rows: [
            ["Radio ID", "your own DMR ID. type it with the number keys, {green} to keep. until you set it, the radio sends 1."],
            ["Talkgroup", "the talkgroup you call. the other radio must be listening to it."],
            ["TX colour code", "must match the other radio, usually 1."],
            ["Power", "1, 2.5 or 5 W."],
          ],
        },
        note: "talk permit, roger beep, VOX and TX timeout are in Menu › Settings › Transmit, for every mode. the radio transmits from 137 to 174 and 400 to 480 MHz, and shows NO TX elsewhere. transmit only where your licence allows.",
      },
      {
        id: "dmr-notes",
        title: "good to know",
        paragraphs: [
          "several repeaters can share a frequency with different colour codes. the colour code filter separates them.",
          "trunked systems (Capacity Plus, Connect Plus, Tier III) move calls to other frequencies, so you only hear what's on the one you're tuned to.",
        ],
      },
    ],
  },
  {
    id: "nxdn",
    heading: "N: NXDN",
    pages: [
      {
        id: "nxdn-screen",
        title: "overview",
        paragraphs: [
          "receives NXDN48 and NXDN96, used by business and rail radio networks (Kenwood NEXEDGE, Icom IDAS). you see who is calling whom, hear it, and can [transmit](#nxdn-tx).",
          "during a call: the talkgroup or unit being called, large. the unit talking. the RAN (the network's colour code). talk time, or Encrypted (named, not played).",
          "on a NEXEDGE trunked control channel, line 1 says NXDN CC, and the radio follows each call to its frequency and comes back after. put the system's other frequencies in your channel list too: it learns which is which, and remembers it after you switch off.",
          "a system with several sites (like OnQ): mark each site's control channels CC and its traffic channels TRUNK, the CC lines first. the radio then roams to the strongest site by itself when the one it's on fades. long {0} on a control channel searches now.",
          { code: "NXDN_CHANNEL(\"OnQ CNT CC1\", 422200000, CC)\nNXDN_CHANNEL(\"OnQ CNT 1\", 422206250, TRUNK)" },
          "names come from your channel list, with NXDN_ID:",
          { code: "NXDN_CHANNEL(\"GO Lakeshore\", 160830000)\nNXDN_ID(100, \"Dispatch\")" },
        ],
        table: {
          columns: ["setting", "Menu › Settings › NXDN"],
          rows: [
            ["Rate", "NXDN48 or NXDN96, for the VFO. a channel has its own"],
            ["RAN", "any, or 0 to 63: hide calls on other RANs"],
            ["Follow calls", "on, or off to stay on the control channel"],
            ["Encrypted", "show or hide"],
          ],
        },
        note: "{#} / {*} step through the talkgroup filters that have NXDN talkgroups in them. long {#} jumps to the strongest channel of the group you're on (GO, OnQ: the channels whose names start with the same letters). long {*} is fast copy. {red} stops the call you're hearing; while following, it skips that talkgroup until it goes quiet.",
      },
      {
        id: "nxdn-tx",
        title: "transmitting",
        paragraphs: [
          "PTT sends a group call on the VFO, or on an NXDN_CHANNEL ending in TX. set TX RAN, Talkgroup and Unit ID in Menu › Settings › NXDN. NXDN96 hasn't been tested on air yet.",
          { code: "NXDN_CHANNEL(\"NXDN Simplex\", 441000000, TX)" },
        ],
      },
    ],
  },
  {
    id: "p25",
    heading: "P: P25",
    pages: [
      {
        id: "p25-screen",
        title: "overview",
        paragraphs: [
          "receives P25, used by public safety, transit and utility networks, such as Metrolinx GO. Phase 1 on conventional channels and trunked control channels, and Phase 2 (two calls per frequency) on trunked voice channels. you see who is calling whom, and hear it.",
          "during a call: the talkgroup, large. the unit talking. the NAC (the network's access code). talk time, or Encrypted (named, not played).",
          "on a trunked control channel, line 2 says P25 trunked, with Ph2 if the site has Phase 2. the radio follows each call to its voice channel and comes back when it ends. the system sends its own channel plan, so you only need the control channels in your list.",
          "a Phase 2 call shows Ph2 TS1 or TS2 and its frequency on line 3. the talker updates mid-call, and a call to a higher priority talkgroup takes over.",
          "names, priorities and filters come from your channel list, with P25_TG:",
          { code: "P25_CHANNEL(\"GO P25 CC1\", 410212500)\nP25_TG(102, \"GO Bus West\")\nP25_TG(114, \"GO Emergency\", P25_PRIORITY(15))\nP25_TG(301, \"GO TS OPS 1\", P25_ENC)\nP25_TG(500, \"Test\", P25_SKIP)" },
          "P25_PRIORITY(n) goes from 1 (lowest) to 15. P25_ENC marks a talkgroup you know is encrypted. P25_SKIP is never followed. TF(...) puts it in a talkgroup filter, as for TETRA.",
        ],
        table: {
          columns: ["key", "does"],
          rows: [
            ["{#} / {*}", "next / previous talkgroup filter, of those with P25 talkgroups in them"],
            ["{red}", "stop the call and skip its talkgroup until it goes quiet. with no call, close the notice of a Phase 2 call not followed"],
            ["long {0}", "on a control channel: search the sites for the strongest now"],
            ["long {*}", "fast copy: key up a radio next to this one, and {green} puts its frequency in the P25 VFO"],
            ["{0}", "call history"],
          ],
        },
      },
      {
        id: "p25-settings",
        title: "settings and roaming",
        paragraphs: [
          "when the control channel fades or is lost, the radio measures the neighbour sites the system announces, then your list's other P25 channels, and moves to the strongest. during a long {0} search the top bar shows SCAN, and then the screen shows Roamed with the channel it moved to. it only roams once it has heard a control channel, never off a conventional one.",
          "the C62 only receives up to about 574 MHz, so 700 and 800 MHz P25 systems are out of reach. use an RTL-SDR for those.",
        ],
        table: {
          columns: ["setting", "Menu › Settings › P25"],
          rows: [
            ["Follow calls", "on, or off to stay on the control channel"],
            ["Encrypted", "show or hide"],
            ["Talkgroups", "all, or listed: only the talkgroups in your list (and not P25_SKIP) are followed"],
            ["Save calls", "keep the calls heard. Phase 2 calls only"],
          ],
        },
      },
      {
        id: "p25-tx",
        title: "transmitting",
        paragraphs: [
          "PTT in P mode sends a P25 Phase 1 group call, on the VFO or a P25 channel that isn't receive only. it hasn't been tested with a real P25 radio yet.",
          "set it up in Menu › Settings › P25, or pick a talkgroup in Menu › Contacts:",
        ],
        table: {
          columns: ["setting", "what to set"],
          rows: [
            ["Talkgroup", "the talkgroup you call. 0: talkgroup 1"],
            ["Radio ID", "your own unit ID. 0: 1"],
            ["Power", "1, 2.5 or 5 W"],
          ],
        },
        note: "the radio transmits from 137 to 174 and 400 to 480 MHz. transmit only where your licence allows.",
      },
    ],
  },
  {
    id: "dstar-ysf",
    heading: "S, Y and R: D-STAR, YSF and dPMR",
    pages: [
      {
        id: "dstar",
        title: "D-STAR",
        paragraphs: [
          "S mode receives D-STAR, the ICOM digital voice used on many ham repeaters. long {5} steps through the modes to it.",
          "a call shows who it's for (CQCQCQ for everyone) large, the caller's callsign and suffix below, and the repeater it came through. the message the caller set (20 characters) goes on the top line once it's in.",
          "if you tune in mid-call, the callsign comes from the data sent along with the voice: it can take a second or two, and the screen says late.",
          "{red} during a call silences it until it ends.",
          "PTT transmits in VFO, or on a channel with TX in your list, from the callsign in Menu › Settings › General. a channel can have its own repeater, with its input frequency in TX(hz):",
          { code: "DSTAR_CHANNEL(\"VE3YYZ\", 442050000, TX(447050000), RPT(\"VE3YYZ B\"))" },
        ],
        table: {
          columns: ["setting", "Menu › Settings › General"],
          rows: [
            ["D-STAR repeater", "the repeater to go through: its callsign, a space and its module letter, as VE3YYZ B. empty: direct. a channel's own RPT comes first"],
            ["D-STAR to", "who you call: a callsign, or a repeater command such as E (echo), U (unlink) or REF001CL (link to reflector 1, module C). empty: CQCQCQ, everyone"],
          ],
        },
      },
      {
        id: "ysf",
        title: "YSF",
        paragraphs: [
          "Y mode receives Yaesu System Fusion (C4FM). it plays the digital voice DN mode that most Yaesu radios use, and shows the caller, who it's for (usually ALL) and the DG-ID.",
          "calls in the full rate VW mode show their callsigns but aren't played.",
          "{red} during a call silences it until it ends.",
          "PTT calls ALL in DN mode, in VFO or on a channel with TX in your list. for a repeater, give the channel its input frequency with TX(hz).",
        ],
      },
      {
        id: "dpmr",
        title: "dPMR",
        paragraphs: [
          "R mode is dPMR, used by Europe's licence-free dPMR446 radios and some business radios. a call shows who is called, the caller and the channel code.",
          "PTT sends clear speech, in VFO or on a channel with TX in your list. set the channel code, called ID and own ID in Menu › Settings › dPMR.",
        ],
        note: "dPMR and D-STAR through a repeater haven't been tested on air yet.",
      },
    ],
  },
  {
    id: "console",
    heading: "control from your computer",
    pages: [
      {
        id: "console-listen",
        title: "the console",
        paragraphs: [
          "plug in the programming cable with the radio on (not in burn mode), open the [console](/projects/c62/listen) in Chrome or Edge and press connect.",
          "you hear the radio live, see the calls, talkgroups and radios it hears, and get an exact copy of its screen with its keys, so you can use the radio from the page. settings can be changed there too.",
          "hold to talk (or the space bar) transmits from your computer's microphone, in FM and DMR.",
          "nothing leaves your computer.",
        ],
      },
      {
        id: "settings-backup",
        title: "back up your settings",
        paragraphs: [
          "on the console's settings page, download a backup saves the radio's settings as a file. open a backup shows which ones differ from the radio: look them over, then save.",
          "it holds the settings only. your channels are in the [channel list](/projects/c62/channels).",
        ],
      },
    ],
  },
  {
    id: "calls-replay",
    heading: "calls and replay",
    pages: [
      {
        id: "call-list",
        title: "recent and saved calls",
        paragraphs: [
          "{0} on the main screen opens the calls. in FM, D and M17 that's the call history, newest first. in T it's the TETRA calls list, with recent and saved calls together.",
          "in the call history, {up} / {down} scroll, {*} / {#} switch between FM, DMR and M17 calls, and {green} plays a call and shows its details. in the details, {up} / {down} go to the newer or older call, {green} plays it again, and {red} goes back.",
          "in the TETRA list, {green} opens a call. on a saved call, {green} plays it, and holding {green} twice deletes the recording.",
          "to keep a mode's calls, turn on Save calls in its page of Menu › Settings.",
          "P2 anywhere replays what was just received. the radio keeps the last 30 seconds. the call history is lost at power off, and TETRA's saved calls stay.",
        ],
      },
    ],
  },
  {
    id: "good-to-know",
    heading: "good to know",
    pages: [
      {
        id: "notes",
        title: "good to know",
        paragraphs: [
          "the radio remembers your frequency, mode and settings about 5 seconds after you change them, or 1 second after you leave the settings menu. if you switch off sooner, the change is lost.",
          "it always starts in VFO mode, on the frequency you were last on.",
          "modes you don't use can be turned off in Menu › Settings › General. side key + {5}, scan and the saved calls skip them. FM is always on.",
          "the volume knob sets volume in hardware, so there's no on-screen volume bar. if it's too quiet at full volume, Menu › Settings › Sound › Speaker boost goes up to 3. broadcast FM can't be boosted.",
        ],
      },
    ],
  },
];
