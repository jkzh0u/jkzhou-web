// How to write a channel list for the C62 firmware and put it on the radio, shown at
// /projects/c62/channels. Taken from the firmware's channel list guide (Super62, c62/channels branch).
// Same shape as the flashing page, so it uses the same guide.

import type { FlashSection } from "./c62Flashing";

export const channelsIntro =
  "the firmware has no channels in it. memory mode channels, TETRA talkgroup names and filters, and DMR names all come from a list you write and flash on its own.";

export const channelsSections: FlashSection[] = [
  {
    id: "writing",
    heading: "writing your list",
    steps: [
      {
        id: "copy",
        title: "1. copy the example list",
        blocks: [
          { type: "p", text: "from the workspace folder (the one that holds `Super62`):" },
          { type: "code", code: "cp Super62/scripts/c62/channels/example.h my_channels.h" },
          {
            type: "p",
            text: "`ttc_tetra.h` is a full real list for Toronto, if you'd like a bigger example.",
          },
        ],
      },
      {
        id: "add",
        title: "2. add your channels",
        blocks: [
          {
            type: "p",
            text: "open `my_channels.h` and write one line per channel, in the order memory mode should step through them:",
          },
          {
            type: "code",
            code: `CPS_CHANNEL("2m Simplex", 146550000, OPMODE_FM)
M17_CHANNEL("M17 Simplex", 433475000)
CPS_CHANNEL("TETRA Site 1", 390012500, OPMODE_TETRA)
CPS_CHANNEL("DMR Rptr", 443850000, OPMODE_DMR)`,
          },
          {
            type: "list",
            items: [
              "name: plain ASCII. the main screen shows 12 characters.",
              "frequency: in Hz, so 390.0125 MHz is `390012500`.",
              "mode: `OPMODE_FM`, `OPMODE_M17`, `OPMODE_TETRA` or `OPMODE_DMR`. each channel starts its own mode. an `M17_CHANNEL` needs no mode and transmits too: end it with `RX_ONLY` to inhibit that.",
            ],
          },
          { type: "p", text: "these channels are receive only. delete the example lines you don't want." },
          {
            type: "p",
            text: "for FM channels with tones and a repeater shift, use `FM_CHANNEL` instead: name, receive and transmit frequency in Hz (transmit `0` for receive only), width (`12500` or `25000`), then the receive and transmit tones: CTCSS in tenths of Hz (`1035` is 103.5 Hz), a DCS code as `D023N` or `D023I` (inverted), or `0` for none:",
          },
          {
            type: "code",
            code: `FM_CHANNEL("2m Calling", 146520000, 146520000, 25000, 0, 0)
FM_CHANNEL("70cm Rptr", 443150000, 448150000, 12500, 1035, 1035)
FM_CHANNEL("GMRS DCS", 462562500, 462562500, 12500, D023N, D023N)`,
          },
          { type: "p", text: "chlist.py checks the tones are real CTCSS tones or DCS codes, and tells you the nearest CTCSS tone if not. you need a licence to transmit on them." },
        ],
      },
      {
        id: "talkgroups",
        title: "3. optional: name TETRA talkgroups",
        blocks: [
          {
            type: "p",
            text: "talkgroups and radios you don't name show as numbers. a line gives an SSI (the decimal ID), the name to show, and which filters it belongs to (the next step), or `0` for none:",
          },
          {
            type: "code",
            code: `TETRA_ID(1001, "Dispatch", TF_PRIORITY(5))  // SSI, name (16 chars), filters
TETRA_ID(9999, "Emergency", TF_EVERY | TF_ALARM)
TETRA_ID_RANGE(500001, 500999, "Unit %u", 500000, 0)  // 500123 -> "Unit 123"
TETRA_LA(1, "Downtown")                     // location area name`,
          },
          {
            type: "list",
            items: [
              "names: up to 16 characters. a range names a whole block of radios at once: the name has one `%u`, which gets the SSI minus the base, so 500123 shows as `Unit 123`.",
              "location areas: `TETRA_LA` names one. until you do, the cell screen shows `LA <n>`.",
              "alarms: `TF_ALARM` makes a talkgroup's calls turn the screen red and beep.",
              "priorities: `TF_PRIORITY(n)`, n from 1 (lowest) to 15, puts a talkgroup ahead of others. the radio plays one call at a time, so a call of higher priority takes over from a lower one, and after one the radio stays on the main carrier for 10 s so it catches the rest of the conversation. alarm talkgroups get 15 unless you give them another number.",
            ],
          },
        ],
      },
      {
        id: "filters",
        title: "4. optional: only hear some talkgroups",
        blocks: [
          {
            type: "p",
            text: "a TETRA cell carries many talkgroups, and you often only care about a few. a filter is a named set of talkgroups. you define filters, say which ones each talkgroup belongs to, and then pick a filter on the radio to hear only those calls.",
          },
          {
            type: "code",
            code: `TETRA_FILTER(OPS, "Operations")
TETRA_FILTER(MAINT, "Maintenance")

TETRA_ID(1001, "Dispatch", TF(OPS))
TETRA_ID(1002, "Yard", TF(OPS) | TF(MAINT))
TETRA_ID(2001, "Maint Crew", TF(MAINT))
TETRA_ID(9999, "Emergency", TF_EVERY | TF_ALARM)`,
          },
          {
            type: "list",
            items: [
              "`TETRA_FILTER` defines a filter: a short id, then the name shown on the radio. up to 30. they come after `TG All`, in the order you write them.",
              "in each `TETRA_ID`, `TF(...)` says which filters it's in. join several with `|`. `TF_EVERY` puts it in every filter, so it always comes through, and `0` puts it in none.",
              "a range can be filtered too: `TETRA_ID_RANGE(500001, 500999, \"Unit %u\", 500000, TF(OPS))`.",
            ],
          },
          {
            type: "p",
            text: "on the radio, in T mode, press # for the next filter and * for the previous one. the top bar shows the one you're on: `TG All` in white lets every call through, and any other filter shows in yellow. a call gets through when its talkgroup is in the filter, or for a call between two radios, when either radio is. its voice, the call screen and call following all go with it, and everything else is ignored.",
          },
          {
            type: "p",
            text: "to hear just one talkgroup without a filter, hold # during a call. it holds that call's talkgroup, or the last one heard, and only its calls come through. press # or * again to release it. the filter starts at `TG All` after every power on.",
          },
        ],
      },
      {
        id: "dmr",
        title: "5. optional: DMR and NXDN names and channels",
        blocks: [
          {
            type: "p",
            text: "`DMR_ID` names a talkgroup or a radio ID, so the D mode screens and the call history show the name instead of the number:",
          },
          {
            type: "code",
            code: `DMR_ID(91, "Worldwide")
DMR_ID(3020, "Ontario")
DMR_ID(3021234, "Bob")`,
          },
          {
            type: "p",
            text: "`DMR_CHANNEL` is a simplex channel D mode can transmit on: name, frequency in Hz, and `\"\"`. set your radio ID and talkgroup first: see [the manual](/projects/c62/manual#dmr-tx).",
          },
          { type: "code", code: `DMR_CHANNEL("DMR Simplex", 441000000, "")` },
          {
            type: "p",
            text: "the third field can instead hold a key, 1 to 10 hex digits: calls on that channel are then encrypted and decrypted with Enhanced Privacy. add `RX_ONLY` at the end to never transmit on it. `CC(n)` (0 to 15) after the key sets the channel's colour code, received and sent; without it, settings › DMR's is used. needs firmware newer than 0.5.1.",
          },
          { type: "code", code: `DMR_CHANNEL("Mall security", 461287500, "", CC(1), RX_ONLY)` },
          {
            type: "p",
            text: "`ZONE(\"Name\")` puts the channels after it in a zone, up to the next `ZONE`; `ZONE()` ends one. on the radio, in memory mode, a long press of up or down goes from zone to zone, and short presses stay inside it. the editor has a zone field on each channel. needs firmware newer than 0.5.1.",
          },
          { type: "code", code: `ZONE("GO")\nNXDN_CHANNEL("GO CN Tower", 160560000, CC)\nZONE()` },
          {
            type: "p",
            text: "NXDN works the same way: `NXDN_CHANNEL` for N mode (receive only, or `TX` at the end to transmit), `NXDN_ID` for names.",
          },
          {
            type: "code",
            code: `NXDN_CHANNEL("GO Lakeshore", 160830000)
NXDN_ID(100, "Dispatch")`,
          },
          {
            type: "p",
            text: "YSF channels (`YSF_CHANNEL`) are simplex by default. for a repeater add `TX(hz)` with its input frequency; it means transmit, and may come anywhere after the frequency. a D-STAR channel takes the same, and `RPT(\"VE3YYZ B\")` for the repeater to go through: its callsign, a space and its module letter. D-STAR repeaters need 0.9.0 or newer.",
          },
          {
            type: "code",
            code: `YSF_CHANNEL("Repeater", 438950000, TX(431350000))\nDSTAR_CHANNEL("VE3YYZ", 442050000, TX(447050000), RPT("VE3YYZ B"))`,
          },
        ],
      },
    ],
  },
  {
    id: "installing",
    heading: "getting it on the radio",
    steps: [
      {
        id: "build",
        title: "6. build the image and check it",
        blocks: [
          {
            type: "code",
            code: `python3 Super62/scripts/chlist.py my_channels.h -o channels.bin
python3 Super62/scripts/chlist.py --show channels.bin`,
          },
          {
            type: "p",
            text: "the script needs only Python 3. if a line is wrong, it stops and gives the line number. `--show` lists what the image holds, so check your channels are all there.",
          },
          {
            type: "p",
            text: "if you'd rather build the list with the firmware, add `-DC62_CHANNELS=../my_channels.h` to the docker build command. the path is relative to the `Super62` folder. the image then comes out as `Super62/build_c62/zephyr/channels.bin`.",
          },
        ],
      },
      {
        id: "flash",
        title: "7. flash it",
        blocks: [
          {
            type: "p",
            text: "the easy way: the [browser flasher](/projects/c62/listen#channels) in Chrome or Edge. fill in your channels in a table, or open your .h to edit it, save it back as .h, and write it to the radio. no Python or cskburn needed. or with cskburn:",
          },
          {
            type: "p",
            text: "put the radio in burn mode: turn it off, hold the lower side key, turn it on, then let go. the screen stays dark. run this with your cable's port in place of `PORT`:",
          },
          {
            type: "code",
            code: "cskburn -s PORT -C 6 -b 115200 -v --verify-all 0x2c0000 channels.bin",
          },
          {
            type: "p",
            text: "finding the port and installing cskburn on your system are steps 1 and 2 of the [flashing instructions](/projects/c62/flashing), which also cover Windows.",
          },
          {
            type: "note",
            text: "this writes only the channel list: your firmware, saved settings and the radio's calibration aren't touched.",
          },
        ],
      },
    ],
  },
];
