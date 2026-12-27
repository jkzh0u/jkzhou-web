"use client";

import { useState, type ReactNode } from "react";
import { Copy, KeyRound, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BTN } from "./C62Ui";
import { formatMhz, parseMhz, parseTone, toneName, type Channel, type ChannelList, type Mode, type PrivacyKey } from "@/lib/c62/chlistModel";
import { rptWord, splitRpt } from "@/lib/c62/dstarRpt";
import { withTransmit } from "./C62ChannelOps";
import {
  CHIP,
  DIGITAL_TX,
  Field,
  INPUT,
  LiveField,
  MODE_ORDER,
  ModeBadge,
  SELECT,
  asciiName,
  channelErrors,
  dpmrText,
  int,
  intOrNone,
  keysFor,
  modeName,
  nacText,
  parseDpmr,
  plain,
  parseZones,
  zonePatch,
  zoneText,
} from "./C62ChannelParts";
import { withWidth } from "./C62ChannelRow";

/* Everything about one channel, beside the table */

/** MHz, and empty is 0 */
const mhz = (s: string) => (s.trim() ? parseMhz(s) : 0);

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="cursor-pointer accent-foreground" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

export default function ChannelPanel({
  c,
  number,
  list,
  set,
  setMode,
  setKeys,
  duplicate,
  remove,
  close,
}: {
  c: Channel;
  number: string;
  list: ChannelList;
  set: (v: Partial<Channel>) => void;
  setMode: (m: Mode) => void;
  setKeys: (k: PrivacyKey[]) => void;
  duplicate: () => void;
  remove: () => void;
  close: () => void;
}) {
  const errs = channelErrors(c);
  const long = c.name.length > 12;
  const fmShift = (mhz: number) => set({ tx: c.rx ? c.rx + Math.round(mhz * 1e6) : 0 });

  return (
    <div className="rounded-md border bg-card @2xl/channels:max-h-[calc(100vh-11rem)] @2xl/channels:overflow-y-auto @2xl/channels:overscroll-contain">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-card px-4 py-2.5">
        <span className="font-mono text-xs text-muted-foreground">{number}</span>
        <ModeBadge mode={c.mode} />
        <span className={cn("min-w-0 flex-1 truncate text-sm", !c.name && "text-muted-foreground italic")}>{c.name || "no name"}</span>
        <div className="flex shrink-0 gap-1">
          <button type="button" className={cn(BTN, "px-2")} onClick={duplicate} title="duplicate" aria-label="duplicate">
            <Copy className="size-3.5" />
          </button>
          <button type="button" className={cn(BTN, "px-2")} onClick={remove} title="delete" aria-label="delete">
            <Trash2 className="size-3.5" />
          </button>
          <button type="button" className={cn(BTN, "px-2")} onClick={close} title="close" aria-label="close">
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-5 p-4">
      <PanelGroup title="channel">
      <Field label="name" hint={long ? `the radio shows the first 12 characters (${c.name.length})` : undefined}>
        <input value={c.name} onChange={(e) => set({ name: asciiName(e.target.value) })} placeholder="name" className={INPUT} />
      </Field>

      <Field label="zone" hint="long up and down on the radio go from zone to zone; empty: none, commas between for more than one">
        <LiveField value={zoneText(c)} format={String} parse={parseZones} onChange={(z) => set(zonePatch(c, z))} placeholder="none" list="c62-zones" />
      </Field>

      </PanelGroup>

      <PanelGroup title="tuning">
      <div className="grid grid-cols-2 gap-3">
        <Field label="mode">
          <select value={c.mode} onChange={(e) => setMode(e.target.value as Mode)} className={SELECT}>
            {MODE_ORDER.map((m) => (
              <option key={m} value={m}>
                {modeName(m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="receive MHz" error={errs.rx}>
          <LiveField value={c.rx} format={formatMhz} parse={mhz} onChange={(rx) => set({ rx })} placeholder="146.5200" bad={!!errs.rx} />
        </Field>
      </div>

      {c.mode === "FM" && (
        <>
          <Field label="transmit MHz" hint={c.tx ? undefined : "empty: receive only"}>
            <LiveField value={c.tx} format={formatMhz} parse={mhz} onChange={(tx) => set({ tx })} placeholder="receive only" />
          </Field>
          <div className="-mt-1.5 flex flex-wrap gap-1">
            {[
              ["simplex", () => set({ tx: c.rx })],
              ["+0.6", () => fmShift(0.6)],
              ["−0.6", () => fmShift(-0.6)],
              ["+5", () => fmShift(5)],
              ["−5", () => fmShift(-5)],
              ["rx only", () => set({ tx: 0 })],
            ].map(([label, fn]) => (
              <button key={label as string} type="button" onClick={fn as () => void} className={cn(CHIP, "border-input text-muted-foreground hover:text-foreground")}>
                {label as string}
              </button>
            ))}
          </div>
          <Field label="bandwidth">
            <select
              value={c.am ? "am" : c.width}
              onChange={(e) => set(withWidth(e.target.value))}
              className={SELECT}
            >
              <option value={25000}>wide, 25 kHz</option>
              <option value={12500}>narrow, 12.5 kHz</option>
              <option value="am">am, receive only (air band)</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="receive tone">
              <LiveField value={c.rxTone} format={toneName} parse={parseTone} onChange={(rxTone) => set({ rxTone })} placeholder="none" list="c62-tones" />
            </Field>
            <Field label="transmit tone">
              <LiveField value={c.txTone} format={toneName} parse={parseTone} onChange={(txTone) => set({ txTone })} placeholder="none" list="c62-tones" />
            </Field>
          </div>
          <p className="-mt-1.5 text-xs text-muted-foreground/70">CTCSS in Hz (103.5) or DCS (D023N, D023I).</p>
        </>
      )}

      {c.mode === "M17" && (
        <Check checked={!c.dmrTx} onChange={(v) => set(withTransmit(c, !v))}>
          transmit inhibit
        </Check>
      )}

      {DIGITAL_TX.includes(c.mode) && c.mode !== "M17" && (
        <Check checked={c.dmrTx} onChange={(v) => set(withTransmit(c, v))}>
          transmit
        </Check>
      )}

      {DIGITAL_TX.includes(c.mode) && c.dmrTx && (
        <Field label="transmit MHz" hint="a repeater's input; empty: simplex">
          <LiveField value={c.p25TxHz ?? 0} format={formatMhz} parse={mhz} onChange={(p25TxHz) => set({ p25TxHz })} placeholder="simplex" />
        </Field>
      )}

      {c.mode === "DSTAR" && c.dmrTx && <RepeaterFields rpt={c.rpt ?? ""} rx={c.rx} onChange={(rpt) => set({ rpt: rpt || undefined })} />}

      {c.mode === "NXDN" && (
        <Field label="rate">
          <select
            value={c.nxdn96 ? "96" : "48"}
            onChange={(e) => set({ nxdn96: e.target.value === "96" || undefined })}
            className={SELECT}
          >
            <option value="48">NXDN48, 4800 bit/s</option>
            <option value="96">NXDN96, 9600 bit/s</option>
          </select>
        </Field>
      )}

      {c.mode === "NXDN" && (
        <Field label="trunked system" hint="control channels are roamed between; traffic channels are where the calls go">
          <select value={c.trunk} onChange={(e) => set({ trunk: e.target.value as Channel["trunk"], ...(e.target.value ? { dmrTx: false } : {}) })} className={SELECT}>
            <option value="">no, a plain channel</option>
            <option value="CC">control channel</option>
            <option value="TRUNK">traffic channel</option>
          </select>
        </Field>
      )}

      {c.mode === "P25" && (
        <>
          <Field label="NAC (hex)" hint="empty: the one heard, else 293">
            <input
              value={nacText(c.p25Nac)}
              onChange={(e) => {
                const h = e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 3);
                set({ p25Nac: h ? Math.min(0xffe, parseInt(h, 16)) : undefined });
              }}
              placeholder="293"
              className={cn(INPUT, "font-mono")}
            />
          </Field>
          {c.dmrTx && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="talkgroup" hint="empty: Settings › P25">
                  <LiveField value={c.p25Tg ?? 0} format={plain} parse={intOrNone(65535)} onChange={(p25Tg) => set({ p25Tg })} placeholder="settings" />
                </Field>
                <Field label="radio ID" hint="empty: Settings › P25">
                  <LiveField value={c.p25Id ?? 0} format={plain} parse={intOrNone(16777215)} onChange={(p25Id) => set({ p25Id })} placeholder="settings" />
                </Field>
              </div>
          )}
        </>
      )}

      {c.mode === "DMR" && (
        <Field label="colour code" hint="received and sent on this channel; settings: Settings › DMR's">
          <select
            value={c.dmrCc ?? ""}
            onChange={(e) => set({ dmrCc: e.target.value === "" ? undefined : Number(e.target.value) })}
            className={SELECT}
          >
            <option value="">settings</option>
            {Array.from({ length: 16 }, (_, i) => (
              <option key={i} value={i}>
                CC {i}
              </option>
            ))}
          </select>
        </Field>
      )}

      {c.mode === "DMR" && (
        <Field label="rx timeslot" hint="heard on this channel; settings: Settings › DMR's slot">
          <select
            value={c.dmrRs ?? ""}
            onChange={(e) => set({ dmrRs: e.target.value === "" ? undefined : Number(e.target.value) })}
            className={SELECT}
          >
            <option value="">settings</option>
            <option value={1}>TS1 only</option>
            <option value={2}>TS2 only</option>
            <option value={3}>both</option>
          </select>
        </Field>
      )}

      {c.mode === "DMR" && c.dmrTx && (
        <Field label="tx timeslot" hint="sent on this channel; settings: Settings › DMR's. Only radios in dual capacity direct mode tell the slots apart">
          <select
            value={c.dmrTs ?? ""}
            onChange={(e) => set({ dmrTs: e.target.value === "" ? undefined : Number(e.target.value) })}
            className={SELECT}
          >
            <option value="">settings</option>
            <option value={1}>TS1</option>
            <option value={2}>TS2</option>
          </select>
        </Field>
      )}

      {c.mode === "DPMR" && (
        <Field label="channel code" hint="received only on this channel, and sent; settings: Settings › dPMR's">
          <select
            value={c.dpmrCc ?? ""}
            onChange={(e) => set({ dpmrCc: e.target.value === "" ? undefined : Number(e.target.value) })}
            className={SELECT}
          >
            <option value="">settings</option>
            {Array.from({ length: 64 }, (_, i) => (
              <option key={i} value={i}>
                CC {i}
              </option>
            ))}
          </select>
        </Field>
      )}

      {c.mode === "DPMR" && c.dmrTx && (
          <Field label="called ID" hint="seven digits, * at the end for a talkgroup (123456*), ******* for everyone; empty: Settings › dPMR's">
            <LiveField
              value={c.dpmrTo ?? 0}
              format={dpmrText}
              parse={parseDpmr}
              onChange={(dpmrTo) => set({ dpmrTo })}
              placeholder="settings"
            />
          </Field>
      )}

      </PanelGroup>

      {(c.mode === "DMR" || c.mode === "NXDN" || c.mode === "DPMR") && (
        <PanelGroup title="privacy">
          {c.mode === "DMR" && (
            <Field label="enhanced privacy key (hex)" error={errs.key} hint="encrypts and decrypts this channel's calls (RC4); empty: none">
              <input
                value={c.key}
                onChange={(e) => set({ key: e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 10) })}
                placeholder="none"
                className={cn(INPUT, "font-mono", errs.key && "border-destructive")}
              />
            </Field>
          )}
          {c.mode === "DMR" && c.key && (
            <Field label="enhanced privacy key ID" hint="sent with the calls; 1 unless the other radios say otherwise">
              <LiveField value={c.keyId ?? 1} format={String} parse={int(255)} onChange={(id) => set({ keyId: id === 1 ? undefined : id })} />
            </Field>
          )}
          <KeysBox c={c} keys={list.keys} setKeys={setKeys} />
        </PanelGroup>
      )}
      </div>
    </div>
  );
}

/** A titled run of the panel's fields */
function PanelGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-xs font-medium text-foreground">{title}</h3>
      {children}
    </section>
  );
}

/** A D-STAR repeater: its callsign and module. A callsign alone gets a module
 *  as repeaters mostly use them: C on 2 m, B on 70 cm */
function RepeaterFields({ rpt, rx, onChange }: { rpt: string; rx: number; onChange: (rpt: string) => void }) {
  const r = splitRpt(rpt);
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="repeater callsign" hint="empty: settings › general › D-STAR rptr">
        <input
          value={r?.call ?? ""}
          onChange={(e) => {
            const call = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);
            onChange(call && rptWord(call, r?.module ?? (rx < 300e6 ? "C" : "B")));
          }}
          placeholder="VE3YYZ"
          className={cn(INPUT, "font-mono")}
        />
      </Field>
      <Field label="module" hint="mostly C on 2 m, B on 70 cm">
        <select value={r?.module ?? ""} disabled={!r} onChange={(e) => r && onChange(rptWord(r.call, e.target.value))} className={cn(SELECT, "disabled:opacity-50")}>
          {!r && <option value="">–</option>}
          {[..."ABCDEFGH"].map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

/** The scrambler and Basic Privacy keys that serve a channel, and its own to add */
function KeysBox({ c, keys, setKeys }: { c: Channel; keys: PrivacyKey[]; setKeys: (k: PrivacyKey[]) => void }) {
  const serving = keysFor(c, keys);
  const dmr = c.mode === "DMR";
  // dPMR's scrambler sends no key ID, as Basic Privacy
  const noId = dmr || c.mode === "DPMR";
  const [keyId, setKeyId] = useState(1);
  const [key, setKey] = useState(0);
  const okKey = dmr ? key >= 1 && key <= 255 : key >= 1 && key <= 32767;
  const clash = keys.some((k) => k.mode === c.mode && k.ref === c.uid && (noId || k.keyId === keyId));

  return (
    <div data-own-undo className="space-y-2 rounded-md border border-amber-500/20 bg-amber-500/5 p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-amber-200">
        <KeyRound className="size-3.5" />
        {dmr ? "basic privacy" : "scrambler"} keys
      </div>
      {serving.length ? (
        <ul className="space-y-1 text-xs">
          {serving.map(({ k, i }) => (
            <li key={i} className="flex items-center gap-2">
              <span className="min-w-0 truncate font-mono">{noId ? `key ${k.key}` : `ID ${k.keyId} · key ${k.key}`}</span>
              <span className="text-muted-foreground">{k.ref !== undefined ? "this channel" : k.channel || "every channel"}</span>
              {k.ref !== undefined && (
                <button type="button" className="ml-auto cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => setKeys(keys.filter((_, j) => j !== i))} aria-label="remove key">
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">none: scrambled calls stay scrambled.</p>
      )}
        <div className="flex items-end gap-2">
          {!noId && (
            <Field label="key ID">
              <LiveField value={keyId} format={String} parse={intOrNone(255)} onChange={setKeyId} />
            </Field>
          )}
          <Field label={dmr ? "key (1 to 255)" : "key (1 to 32767)"}>
            <LiveField value={key} format={plain} parse={intOrNone(dmr ? 255 : 32767)} onChange={setKey} placeholder={dmr ? "7" : "1234"} />
          </Field>
          <button
            type="button"
            className={cn(BTN, "shrink-0")}
            disabled={!okKey || clash}
            title={clash ? "this channel has that key already" : undefined}
            onClick={() => {
              setKeys([...keys, { mode: c.mode as "DMR" | "NXDN" | "DPMR", keyId: noId ? 0 : keyId, key, channel: "", ref: c.uid }]);
              setKey(0);
            }}
          >
            add
          </button>
        </div>
      <p className="text-xs text-muted-foreground/70">keys for every channel or a group (GO*) are in the keys tab.</p>
    </div>
  );
}
