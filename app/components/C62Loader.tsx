"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { buildChannelList, checkImage, ListError, type BuildResult } from "@/lib/c62/chlist";
import { BurnError, CskBurner, explainSerialError, webSerial } from "@/lib/c62/cskburn";
import { emptyList, pullBest, readImage, readList, writeList, type ChannelList } from "@/lib/c62/chlistModel";
import { writeChirp } from "@/lib/c62/chirpCsv";
import C62ListEditor, { listProblems } from "./C62ListEditor";
import type { ChirpFile } from "./C62Chirp";
import { BTN, BTN_MAIN, BTN_PRIMARY, Badge, Card, INPUT, Segmented, Toggle } from "./C62Ui";
import { Button } from "@/app/components/ui/button";
import { Progress } from "@/app/components/ui/progress";
import { Separator } from "@/app/components/ui/separator";
import { ChevronDown, Download, FilePlus2, FileSpreadsheet, FolderOpen, HardDriveDownload, HardDriveUpload, Radio, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CHANNELS_ADDR,
  editAddr,
  DSP_ADDR,
  FIRMWARE_ADDR,
  LANG_ADDR,
  FirmwareError,
  PARTITION_SIZE,
  checkFirmware,
  checkLang,
  parseSums,
  sha256,
} from "@/lib/c62/firmware";

const LISTS = "https://raw.githubusercontent.com/jkzh0u/Super62/refs/heads/c62/stable/scripts/c62/channels/";
/** The latest release, and its files, through this site (GitHub's downloads refuse other sites' pages) */
const RELEASE_API = "/api/c62/release";

type Ready = { image: Uint8Array; summary: string; warning?: string };
type Firmware = { image: Uint8Array; summary: string };
type FirmwareSource = "none" | "release" | "file";
type Release = { tag: string; name: string };
type Part = { name: string; addr: number; data: Uint8Array };
type Step = "idle" | "connecting" | "burner" | "writing" | "reading" | "done" | "failed";
type Job = "write" | "backup" | "pull";
type Say = (line: string) => void;

function summarize(r: BuildResult): Ready {
  const modes = Object.entries(r.modes)
    .map(([mode, n]) => `${n} ${mode}`)
    .join(", ");
  const extra = [
    r.talkgroups ? `${r.talkgroups} TETRA names` : "",
    r.dmrNames ? `${r.dmrNames} DMR, NXDN and P25 names` : "",
  ].filter(Boolean);
  return {
    image: r.image,
    summary: `${r.channels} channels${modes ? ` (${modes})` : ""}${extra.length ? `, ${extra.join(", ")}` : ""}. ${r.image.length} bytes.`,
    warning:
      r.skippedNxdn || r.skippedP25 || r.skippedDv
        ? `${[r.skippedNxdn ? `${r.skippedNxdn} NXDN` : "", r.skippedP25 ? `${r.skippedP25} P25` : "", r.skippedDv ? `${r.skippedDv} D-STAR/YSF/dPMR` : ""].filter(Boolean).join(" and ")} channels left out: older firmware doesn't have these modes.`
        : undefined,
  };
}

const kb = (n: number) => `${Math.round(n / 1024)} KB`;

/** The whole flash, for a backup */
const FLASH_SIZE = 0x400000;

function minutes(ms: number): string {
  const m = Math.round(ms / 60000);
  return m < 1 ? "less than a minute" : m === 1 ? "about a minute" : `about ${m} minutes`;
}

/** A labelled run of buttons: the toolbar's groups */
function ToolGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Which page of the flasher: the firmware, or the channel list */
export type LoaderPart = "firmware" | "channels";

/** dock: where the channels page puts its console, below what scrolls */
export default function C62Loader({ part, dock }: { part: LoaderPart; dock?: HTMLElement | null }) {
  const fwPage = part === "firmware";
  const [supported, setSupported] = useState<boolean | null>(null);

  const [fwSource, setFwSource] = useState<FirmwareSource>("none");
  const [release, setRelease] = useState<Release | null>(null);
  const [firmware, setFirmware] = useState<Firmware | null>(null);
  const [writeDsp, setWriteDsp] = useState(true);
  /** The language pack that goes with the firmware chosen, if there is one */
  const [lang, setLang] = useState<Uint8Array | null>(null);
  const [writeLang, setWriteLang] = useState(true);
  const [langError, setLangError] = useState("");
  const [fwError, setFwError] = useState("");
  const [fwLoading, setFwLoading] = useState(false);
  const releaseFiles = useRef(new Map<string, Promise<Uint8Array>>());
  const consoleEnd = useRef<HTMLDivElement>(null);
  /** The choice now, for a release download that ends after another choice */
  const fwChoice = useRef<FirmwareSource>("none");

  const [text, setText] = useState("");
  const [view, setView] = useState<"table" | "text">("table");
  const [table, setTable] = useState<ChannelList>(emptyList);
  const [listName, setListName] = useState("channels");
  /** The opened file had comments, which the table doesn't keep */
  const [hadComments, setHadComments] = useState(false);
  /** A CHIRP CSV file opened, not added yet */
  const [chirp, setChirp] = useState<ChirpFile | null>(null);
  const [nxdn, setNxdn] = useState(true);
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState("");

  const [step, setStep] = useState<Step>("idle");
  const [progress, setProgress] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [eta, setEta] = useState("");
  const [backup, setBackup] = useState<{ url: string; name: string } | null>(null);
  /** The channels page keeps its console folded to one line until asked */
  const [consoleOpen, setConsoleOpen] = useState(false);
  /** Writing waits for this: a backup is the only way back for a radio */
  const [backedUp, setBackedUp] = useState(false);

  // Web Serial is only known in the browser
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(webSerial() !== null);
    fetch(RELEASE_API)
      .then((r) => (r.ok ? r.json() : null))
      .then((r: Release | null) => r && setRelease(r))
      .catch(() => {});
  }, []);

  // The console shows its last line
  useEffect(() => {
    const box = consoleEnd.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [log]);

  const busy = step === "connecting" || step === "burner" || step === "writing" || step === "reading";

  // Leaving mid-write leaves the radio half written (burn mode still
  // recovers it): the browser asks first
  useEffect(() => {
    if (!busy) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [busy]);

  /** A file of the latest release, checked against its SHA256SUMS.txt; fetched once */
  const releaseFile = (name: string): Promise<Uint8Array> => {
    if (!release) return Promise.reject(new FirmwareError("the latest release isn't known: is the site reachable?"));
    const key = `${release.tag}/${name}`;
    let file = releaseFiles.current.get(key);
    if (!file) {
      file = (async () => {
        const get = async (n: string) => {
          const res = await fetch(`${RELEASE_API}/${release.tag}/${n}`);
          if (!res.ok) throw new FirmwareError(`could not fetch ${n} (${res.status})`);
          return new Uint8Array(await res.arrayBuffer());
        };
        const [sums, data] = await Promise.all([get("SHA256SUMS.txt"), get(name)]);
        const want = parseSums(new TextDecoder().decode(sums)).get(name);
        if (!want || want !== (await sha256(data)))
          throw new FirmwareError(`${name} doesn't match the release's checksum: not written`);
        return data;
      })();
      file.catch(() => releaseFiles.current.delete(key));
      releaseFiles.current.set(key, file);
    }
    return file;
  };

  const chooseFirmware = async (source: FirmwareSource) => {
    setFwSource(source);
    fwChoice.current = source;
    setFirmware(null);
    setFwError("");
    setLang(null);
    setLangError("");
    setStep("idle");
    if (source !== "release") return;
    setFwLoading(true);
    try {
      const image = await releaseFile("super62.bin");
      checkFirmware(image);
      // Releases before the translations have no lang.bin
      const sums = await fetch(`${RELEASE_API}/${release?.tag}/SHA256SUMS.txt`);
      if (!sums.ok) throw new FirmwareError(`could not fetch SHA256SUMS.txt (${sums.status})`);
      let pack: Uint8Array | null = null;
      if (parseSums(await sums.text()).has("lang.bin")) {
        pack = await releaseFile("lang.bin");
        checkLang(pack);
      }
      if (fwChoice.current !== "release") return;
      setLang(pack);
      setFirmware({ image, summary: `${release?.name}: ${kb(image.length)}, checksum matches the release.` });
    } catch (e) {
      if (fwChoice.current === "release") setFwError(e instanceof Error ? e.message : String(e));
    } finally {
      setFwLoading(false);
    }
  };

  const pickFirmware = async (file: File | undefined) => {
    if (!file) return;
    setFirmware(null);
    setFwError("");
    setStep("idle");
    const image = new Uint8Array(await file.arrayBuffer());
    try {
      const version = checkFirmware(image);
      setFirmware({ image, summary: `${file.name}: Super62${version ? ` ${version}` : ""}, ${kb(image.length)}.` });
    } catch (e) {
      setFwError(e instanceof Error ? e.message : String(e));
    }
  };

  const pickLang = async (file: File | undefined) => {
    if (!file) return;
    setLang(null);
    setLangError("");
    setStep("idle");
    const data = new Uint8Array(await file.arrayBuffer());
    try {
      checkLang(data);
      setLang(data);
      setWriteLang(true);
    } catch (e) {
      setLangError(e instanceof Error ? e.message : String(e));
    }
  };

  const compile = (source: string, keepNxdn = nxdn) => {
    setReady(null);
    setError("");
    setStep("idle");
    if (!source.trim()) return;
    try {
      setReady(summarize(buildChannelList(source, keepNxdn)));
    } catch (e) {
      setError(e instanceof ListError ? e.message : String(e));
    }
  };

  /** A list's text in: the text, its image, and the table when it reads */
  const takeText = (source: string, name: string) => {
    setText(source);
    setListName(name.replace(/\.(h|txt)$/i, ""));
    setHadComments(/\/\*|\/\//.test(source));
    compile(source);
    try {
      setTable(readList(source));
    } catch {
      setView("text"); // the error shows under the text
    }
  };

  /** A list read from an image (a .bin, or the radio): into the table */
  const takeList = (list: ChannelList, name: string) => {
    const source = writeList(list);
    setText(source);
    setListName(name);
    setHadComments(false);
    setTable(list);
    setView("table");
    compile(source);
  };

  const editTable = (list: ChannelList) => {
    setTable(list);
    setStep("idle");
    const empty = Object.values(list).every((v) => v.length === 0);
    const source = empty ? "" : writeList(list);
    setText(source);
    const problems = listProblems(list);
    if (problems.length) {
      setReady(null);
      setError(problems.join("\n"));
    } else compile(source);
  };

  const showTable = () => {
    try {
      setTable(readList(text));
      setView("table");
      return true;
    } catch (e) {
      setError(`the table can't show this yet: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  };

  /** A CHIRP CSV file: the table shows what it would add */
  const pickChirp = async (file: File | undefined) => {
    if (!file) return;
    const bytes = await file.arrayBuffer();
    let source: string;
    try {
      source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      source = new TextDecoder("windows-1252").decode(bytes); // saved by a spreadsheet
    }
    if (view === "text" && !showTable()) return;
    setChirp((c) => ({ name: file.name, text: source, nonce: (c?.nonce ?? 0) + 1 }));
  };

  const download = (data: BlobPart, name: string) => {
    const url = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const loadExample = async (file: string) => {
    setError("");
    try {
      const res = await fetch(LISTS + file);
      if (!res.ok) throw new Error(`could not fetch ${file} (${res.status})`);
      takeText(await res.text(), file);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  };

  const pickList = async (file: File | undefined) => {
    if (!file) return;
    if (file.name.toLowerCase().endsWith(".csv")) return pickChirp(file);
    setChirp(null);
    setError("");
    setReady(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (file.name.toLowerCase().endsWith(".bin")) {
      try {
        checkImage(bytes);
        takeList(readImage(bytes), file.name.replace(/\.bin$/i, ""));
      } catch (e) {
        setError(e instanceof ListError ? e.message : String(e));
      }
      return;
    }
    takeText(new TextDecoder().decode(bytes), file.name);
  };

  const clearList = () => {
    setChirp(null);
    setText("");
    setTable(emptyList());
    setHadComments(false);
    setReady(null);
    setError("");
    setStep("idle");
  };

  // Each page writes its own part: the firmware, or the channel list
  const withFirmware = fwPage && fwSource !== "none";
  const fwReady = !withFirmware || firmware !== null;
  const listGoes = !fwPage && ready !== null;
  const nothing = !withFirmware && !listGoes;
  // A channel list alone can always be written again: only a firmware waits for the backup
  const canWrite = !busy && !fwLoading && fwReady && !nothing && !error && (!withFirmware || backedUp);

  /** Find the radio, start the burner, then do the job; the port is closed after */
  const run = async (which: Job, work: (burner: CskBurner, say: Say) => Promise<void>) => {
    const serial = webSerial();
    if (!serial || busy) return;
    const fail = (message: string) => {
      setJob(which);
      setLog([message]);
      setProgress(0);
      setEta("");
      setStep("failed");
    };
    let port;
    try {
      port = await serial.requestPort();
    } catch (e) {
      fail(explainSerialError(e));
      return;
    }
    setJob(which);
    setLog([]);
    setProgress(0);
    setEta("");
    const say: Say = (line) => setLog((l) => [...l, line]);
    const burner = new CskBurner(port);
    try {
      setStep("connecting");
      await burner.open();
      say("looking for the radio in burn mode...");
      if (!(await burner.sync(10000)))
        throw new BurnError(
          "no answer. is the radio in burn mode (off, hold the lower side key, turn it on), and is this the cable's port?",
        );
      say("found it. loading the burner...");
      setStep("burner");
      const res = await fetch("/c62/burner_venus.bin");
      if (!res.ok) throw new BurnError("could not fetch the burner");
      await burner.loadBurner(new Uint8Array(await res.arrayBuffer()), (d, t) => setProgress(d / t));
      setProgress(0);
      await work(burner, say);
      setStep("done");
    } catch (e) {
      say(e instanceof BurnError ? e.message : explainSerialError(e));
      setStep("failed");
    } finally {
      setEta("");
      await burner.close();
    }
  };

  const write = async () => {
    if (!canWrite) return;
    // What goes where: the firmware last, so a radio that stops halfway
    // through never starts a new firmware with missing pieces
    let parts: Part[];
    try {
      parts = [];
      if (withFirmware && writeDsp)
        parts.push({ name: "the DSP firmware", addr: DSP_ADDR, data: await releaseFile("dsp_firmware.bin") });
      if (withFirmware && writeLang && lang) parts.push({ name: "the language pack", addr: LANG_ADDR, data: lang });
      if (listGoes && ready) parts.push({ name: "the channel list", addr: CHANNELS_ADDR, data: ready.image });
      if (withFirmware && firmware) parts.push({ name: "the firmware", addr: FIRMWARE_ADDR, data: firmware.image });
    } catch (e) {
      setJob("write");
      setLog([e instanceof Error ? e.message : String(e)]);
      setStep("failed");
      return;
    }
    if (parts.some((p) => p.data.length > PARTITION_SIZE)) return;
    const total = parts.reduce((n, p) => n + p.data.length, 0);

    await run("write", async (burner, say) => {
      setStep("writing");
      let before = 0;
      for (const p of parts) {
        say(`writing ${p.name} (${kb(p.data.length)})...`);
        await burner.writeAndVerify(p.addr, p.data, (d, t) =>
          setProgress((before + (p.data.length * d) / t) / total),
        );
        before += p.data.length;
      }
      say("written, and the radio read all of it back the same.");
    });
  };

  /** The channel list the radio holds, into the table */
  const pull = () =>
    run("pull", async (burner, say) => {
      setStep("reading");
      say("reading the radio's channel list...");
      let got;
      let list: ChannelList;
      try {
        const read = (a: number, n: number) => burner.readFlash(a, n);
        got = await pullBest(read, CHANNELS_ADDR, await editAddr(read), (d, t) => setProgress(d / t));
        list = readImage(got.image);
      } catch (e) {
        throw e instanceof ListError ? new BurnError(e.message) : e;
      }
      if (got.edited) say(`this is the list edited on the radio (edit ${got.seq}).`);
      else if (got.ignored)
        say("an edited copy on the radio was made from an older flashed list, so the radio ignores it too: this is the flashed list.");
      takeList(list, `c62-channels-${new Date().toISOString().slice(0, 10)}`);
      const names = list.dmrNames.length + list.nxdnNames.length + list.p25Talkgroups.length + list.talkgroups.length;
      say(
        `read ${list.channels.length} channels${names ? `, ${names} names` : ""}${list.keys.length ? `, ${list.keys.length} keys` : ""}. it's in the table: edit it, save it, or write it back.`,
      );
    });

  const readBackup = () =>
    run("backup", async (burner, say) => {
      setStep("reading");
      say("reading the whole flash (4 MB)...");
      const start = Date.now();
      const data = await burner.readAndVerify(0, FLASH_SIZE, (d, t) => {
        setProgress(d / t);
        const spent = Date.now() - start;
        if (spent > 5000) setEta(`${minutes((spent * (t - d)) / d)} left`);
      });
      const name = `c62-backup-${new Date().toISOString().slice(0, 10)}.bin`;
      if (backup) URL.revokeObjectURL(backup.url);
      const url = URL.createObjectURL(new Blob([data as BlobPart], { type: "application/octet-stream" }));
      setBackup({ url, name });
      setBackedUp(true);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      say(`read all ${data.length} bytes in ${minutes(Date.now() - start)}, and they match the radio's own md5.`);
    });

  const empty = Object.values(table).every((v) => v.length === 0) && !text;
  const fmChannels = table.channels.some((c) => c.mode === "FM");
  const stats: string[] = [];
  if (view === "table" && !empty) {
    const modes: Record<string, number> = {};
    for (const c of table.channels) modes[c.mode] = (modes[c.mode] ?? 0) + 1;
    for (const [m, n] of Object.entries(modes)) stats.push(`${n} ${m}`);
    const names = table.dmrNames.length + table.nxdnNames.length + table.p25Talkgroups.length;
    if (names) stats.push(`${names} names`);
    if (table.talkgroups.length + table.ranges.length) stats.push(`${table.talkgroups.length + table.ranges.length} TETRA names`);
    if (table.keys.length) stats.push(`${table.keys.length} keys`);
  }

  // Nothing on the server: the controls depend on the browser (Web Serial,
  // the release lookup, form state it restores), so they're drawn after load
  if (supported === null) return <div className="min-h-[40rem]" />;

  if (supported === false) {
    return (
      <Card title="Web Serial needed">
        <p className="text-muted-foreground">
          this page needs Web Serial, which Chrome, Edge and Opera have on a computer. Firefox, Safari and phones
          don&apos;t. you can still flash with cskburn: the steps are on the{" "}
          <Link href="/projects/c62/flashing#cskburn" className="underline underline-offset-2 hover:text-foreground">
            flashing page
          </Link>
          .
        </p>
      </Card>
    );
  }

  const percent = Math.round((step === "done" ? 1 : busy ? progress : 0) * 100);
  const statusBadges = (
    <span className="flex items-center gap-2">
      {eta && <span className="text-xs text-muted-foreground">{eta}</span>}
      {step === "done" && <Badge tone="green">done</Badge>}
      {step === "failed" && <Badge tone="red">failed</Badge>}
      {busy && <Badge tone="amber">{percent}%</Badge>}
    </span>
  );
  const consoleBox = (height: string) => (
    <div className={cn("overflow-y-auto rounded-md border bg-muted/30 p-3 font-mono text-xs leading-relaxed text-muted-foreground", height)}>
      {log.length === 0 && <p>ready.</p>}
      {log.map((line, i) => (
        <p key={i} className={step === "failed" && i === log.length - 1 ? "text-destructive" : ""}>
          {line}
        </p>
      ))}
      <div ref={consoleEnd} />
    </div>
  );
  const credits = (
    <>
      uses the CSK6 burner from LISTENAI&apos;s{" "}
      <a href="https://github.com/LISTENAI/cskburn" className="underline underline-offset-2 hover:text-foreground">
        cskburn
      </a>{" "}
      (Apache-2.0). your files stay in your browser.
    </>
  );
  const writeLabel = busy && job === "write" ? "writing..." : fwPage ? "write the firmware" : "write to radio";

  return (
    <div
      className={cn(
        "dark:[color-scheme:dark]",
        fwPage ? "grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]" : "space-y-6",
      )}
    >
      <div className="min-w-0 space-y-6">
        {fwPage && (
        <div className="grid gap-4 xl:grid-cols-2">
        <Card step={1} title="burn mode" description="first, every time">
          <p className="max-w-3xl text-muted-foreground">
            plug in the cable, then turn the radio on holding the lower side key. the screen stays dark. Windows may
            need the cable&apos;s{" "}
            <Link href="/projects/c62/flashing#port" className="underline underline-offset-2 hover:text-foreground">
              driver
            </Link>
            .
          </p>
        </Card>

        {fwPage && (
        <Card step={2} title="back up the radio" description="once, before your first flash">
          <p className="max-w-3xl text-muted-foreground">
            it holds this radio&apos;s calibration and is the only way back to stock. takes a few minutes; keep the file
            safe.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="outline" className={BTN_MAIN} disabled={busy} onClick={readBackup}>
              <HardDriveDownload className="size-4" />
              {busy && job === "backup" ? "reading..." : "back up the radio"}
            </Button>
            {busy && job === "backup" && (
              <span className="font-mono text-xs text-muted-foreground">
                {Math.round(progress * 100)}%{eta ? `, ${eta}` : ""}
              </span>
            )}
            {backup && step !== "reading" && (
              <span className="text-muted-foreground">
                saved as <span className="font-mono text-xs text-foreground">{backup.name}</span>.{" "}
                <a href={backup.url} download={backup.name} className="underline underline-offset-2 hover:text-foreground">
                  save it again
                </a>
              </span>
            )}
          </div>
          {job === "backup" && step === "failed" && log.length > 0 && (
            <p className="mt-3 max-w-3xl text-destructive">{log[log.length - 1]}</p>
          )}
        </Card>
        )}
        </div>
        )}

        {!fwPage && (
        <Card className="overflow-visible">
          <div className="-mx-5 -mt-1 mb-4 space-y-4 border-b px-5 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div>
                <h2 className="text-lg font-medium text-foreground">channel list</h2>
                <p className="text-xs text-muted-foreground">pull, edit, write back. save a .h to keep a copy.</p>
              </div>
              <Segmented
                label="list view"
                value={view}
                options={[
                  ["table", "table"],
                  ["text", "text (.h)"],
                ]}
                onChange={(v) => {
                if (v === "table") showTable();
                else setView("text");
              }}
              />
            </div>
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <ToolGroup label="radio">
                <Button className={cn(BTN_PRIMARY, "gap-2")} disabled={busy} onClick={pull}>
                  <Radio className="size-4" />
                  {busy && job === "pull" ? "reading..." : "pull from radio"}
                </Button>
                <Button
                  className={cn(BTN_PRIMARY, "gap-2")}
                  disabled={!canWrite}
                  onClick={write}
                  title={nothing ? "make or open a channel list first" : error ? "the list has a problem: see below" : undefined}
                >
                  <Zap className="size-4" />
                  {writeLabel}
                </Button>
              </ToolGroup>
              <ToolGroup label="start from">
                <label className={cn(BTN, "h-9")}>
                  <FolderOpen className="size-3.5" />
                  open a file
                  <input type="file" accept=".h,.txt,.bin,.csv" className="sr-only" onChange={(e) => pickList(e.target.files?.[0])} />
                </label>
                <label className={cn(BTN, "h-9")} title="add channels from a CSV file exported by CHIRP">
                  <FileSpreadsheet className="size-3.5" />
                  import chirp csv
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = ""; // the same file again is a change too
                      void pickChirp(f);
                    }}
                  />
                </label>
                <button type="button" onClick={() => loadExample("example.h")} className={cn(BTN, "h-9")}>
                  <FilePlus2 className="size-3.5" />
                  example
                </button>
                <button type="button" onClick={() => loadExample("ttc_tetra.h")} className={cn(BTN, "h-9")}>
                  <FilePlus2 className="size-3.5" />
                  TTC
                </button>
              </ToolGroup>
              <ToolGroup label="keep a copy">
                <button type="button" disabled={!text} onClick={() => download(text, `${listName}.h`)} className={cn(BTN, "h-9")}>
                  <Download className="size-3.5" />
                  save .h
                </button>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => ready && download(ready.image as BlobPart, `${listName}.bin`)}
                  className={cn(BTN, "h-9")}
                >
                  <Download className="size-3.5" />
                  save .bin
                </button>
                <button
                  type="button"
                  disabled={view !== "table" || !fmChannels}
                  onClick={() => download(writeChirp(table.channels), `${listName}-chirp.csv`)}
                  className={cn(BTN, "h-9")}
                  title="the FM and AM channels, for CHIRP. zones and other modes aren't in it"
                >
                  <Download className="size-3.5" />
                  save chirp csv
                </button>
              </ToolGroup>
              {(text || ready || error) && (
                <button type="button" onClick={clearList} className={cn(BTN, "h-9 text-muted-foreground lg:ml-auto")}>
                  start over
                </button>
              )}
            </div>
            <p className="rounded-md bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">burn mode first:</span> cable in, radio off, hold the lower side
              key, turn it on (the screen stays dark), then pull or write. only the channel list changes; settings and
              calibration stay. windows may need the{" "}
              <Link href="/projects/c62/flashing#port" className="underline underline-offset-2 hover:text-foreground">
                driver
              </Link>
              .
            </p>
            {stats.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {stats.map((t) => (
                  <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
                    {t}
                  </span>
                ))}
                {ready && (
                  <span className="ml-auto flex items-center gap-2 text-muted-foreground">
                    <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                      <span
                        className={cn("block h-full rounded-full", ready.image.length > 0.9 * 65536 ? "bg-amber-400" : "bg-sky-400")}
                        style={{ width: `${Math.min(100, (ready.image.length / 65536) * 100)}%` }}
                      />
                    </span>
                    {kb(ready.image.length)} of 64 KB
                  </span>
                )}
              </div>
            )}
          </div>
          {job === "pull" && step === "failed" && log.length > 0 && (
            <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
              couldn&apos;t pull the list: {log[log.length - 1]}
            </p>
          )}
          {empty && view === "table" && !chirp && (
            <div className="mb-4 rounded-md border border-dashed px-4 py-6 text-center text-muted-foreground">
              <HardDriveUpload className="mx-auto mb-2 size-5" />
              nothing here yet. pull your radio&apos;s list to edit what it has, or add channels below.
            </div>
          )}
          {view === "table" && hadComments && (
            <p className="mb-3 text-muted-foreground">comments in your file aren&apos;t kept here.</p>
          )}
          {view === "table" && <C62ListEditor list={table} onChange={editTable} chirp={chirp} onChirpClose={() => setChirp(null)} />}
          {view === "text" && (
            <textarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                compile(e.target.value);
              }}
              spellCheck={false}
              placeholder={'CPS_CHANNEL("2m Simplex", 146550000, OPMODE_FM)'}
              className={cn(INPUT, "h-72 w-full resize-y py-3 font-mono text-xs leading-relaxed")}
            />
          )}
          {error && (
            <p className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 font-mono text-xs whitespace-pre-line text-destructive">
              {error}
            </p>
          )}
          {ready && (
            <div className="mt-4 space-y-1">
              <p className="text-foreground">{ready.summary}</p>
              {ready.warning && <p className="text-muted-foreground">{ready.warning}</p>}
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t pt-3">
            <Toggle
              checked={nxdn}
              onChange={(v) => {
                setNxdn(v);
                compile(text, v);
              }}
              className="text-xs text-muted-foreground"
            >
              keep NXDN and P25 channels, names and keys (turn off for firmware before 0.4.0)
            </Toggle>
            <p className="text-xs text-muted-foreground">{credits}</p>
          </div>
        </Card>
        )}
      </div>

      {fwPage ? (
        <Card step={3} title="write it" className="self-start lg:sticky lg:top-0">
          <div className="space-y-5">
            <section className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">firmware</p>
              <div className="space-y-1.5" role="radiogroup" aria-label="firmware">
                {(
                  [
                    [
                      "release",
                      release ? `the latest release, ${release.name}` : "the latest release (looking it up...)",
                      !release,
                    ],
                    ["file", "one you built (zephyr.bin)", false],
                  ] as [FirmwareSource, string, boolean][]
                ).map(([value, label, off]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={fwSource === value}
                    disabled={off || busy}
                    onClick={() => chooseFirmware(value)}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                      fwSource === value ? "border-ring bg-muted text-foreground" : "border-input text-muted-foreground hover:bg-muted/50",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded-full border",
                        fwSource === value ? "border-primary" : "border-input",
                      )}
                    >
                      {fwSource === value && <span className="size-2 rounded-full bg-primary" />}
                    </span>
                    {label}
                  </button>
                ))}
              </div>
              {fwSource === "file" && (
                <label className={BTN}>
                  <FolderOpen className="size-3.5" />
                  open zephyr.bin
                  <input type="file" accept=".bin" className="sr-only" onChange={(e) => pickFirmware(e.target.files?.[0])} />
                </label>
              )}
              {withFirmware && (
                <Toggle checked={writeDsp} disabled={busy} onChange={setWriteDsp} className="text-muted-foreground">
                  also the DSP firmware (first time, or when a release says)
                </Toggle>
              )}
              {fwSource === "file" && (
                <label className={BTN}>
                  <FolderOpen className="size-3.5" />
                  open lang.bin (other languages, optional)
                  <input type="file" accept=".bin" className="sr-only" onChange={(e) => pickLang(e.target.files?.[0])} />
                </label>
              )}
              {withFirmware && lang && (
                <Toggle checked={writeLang} disabled={busy} onChange={setWriteLang} className="text-muted-foreground">
                  also the other languages (lang.bin, {kb(lang.length)})
                </Toggle>
              )}
              {langError && <p className="font-mono text-xs text-destructive">{langError}</p>}
              {fwLoading && <p className="text-muted-foreground">fetching the release...</p>}
              {fwError && <p className="font-mono text-xs text-destructive">{fwError}</p>}
              {firmware && <p className="text-foreground">{firmware.summary}</p>}
            </section>

            <Separator />

            <section className="space-y-3">
              {withFirmware && (
                <Toggle
                  checked={backedUp}
                  disabled={busy}
                  onChange={setBackedUp}
                  className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-amber-200"
                >
                  I&apos;ve backed up this radio.
                </Toggle>
              )}
              <Button className={cn(BTN_PRIMARY, "w-full")} disabled={!canWrite} onClick={write}>
                <Zap className="size-4" />
                {writeLabel}
              </Button>
              {job === "write" && step === "failed" && log.length > 0 && (
                <p className="text-destructive">{log[log.length - 1]}</p>
              )}
              {nothing ? (
                <p className="text-muted-foreground">pick a firmware.</p>
              ) : (
                withFirmware && !backedUp && <p className="text-muted-foreground">tick the backup box first.</p>
              )}
              <p className="leading-relaxed text-muted-foreground">
                {withFirmware
                  ? "about a minute, two with the DSP. keep this page open; if it stops, write it again from burn mode."
                  : "a few seconds."}{" "}
                settings and calibration stay.
              </p>
            </section>

            <Separator />

            <section>
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">console</p>
                {statusBadges}
              </div>
              <Progress value={percent} className="mt-2 h-1.5" />
              <div className="mt-3">{consoleBox("h-56 lg:h-72")}</div>
              {job === "write" && step === "done" && (
                <p className="mt-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-emerald-300">
                  done. restart the radio.
                </p>
              )}
              {job === "backup" && step === "done" && backup && (
                <p className="mt-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-emerald-300">
                  saved {backup.name}.
                </p>
              )}
              <p className="mt-4 text-xs leading-relaxed text-muted-foreground">{credits}</p>
            </section>
          </div>
        </Card>
      ) : (
        /* the channels page keeps its progress and console at the bottom of the screen, under the list */
        dock && createPortal(
          <div className="border-t bg-card px-4 py-2.5 md:px-6">
            <div className="flex items-center gap-3">
              <p className="text-xs font-medium text-muted-foreground">console</p>
              <Progress value={percent} className="h-1.5 min-w-16 flex-1" />
              {statusBadges}
              <Button
                className={cn(BTN_PRIMARY, "h-7 gap-1.5 px-2.5 text-xs")}
                disabled={!canWrite}
                onClick={write}
                title={nothing ? "make or open a channel list first" : error ? "the list has a problem: see above" : undefined}
              >
                <Zap className="size-3.5" />
                {writeLabel}
              </Button>
              <button
                type="button"
                className={cn(BTN, "h-7 px-2 text-xs")}
                aria-expanded={consoleOpen || step === "failed"}
                onClick={() => {
                  setConsoleOpen((o) => !o);
                  requestAnimationFrame(() => {
                    const box = consoleEnd.current?.parentElement;
                    if (box) box.scrollTop = box.scrollHeight;
                  });
                }}
              >
                {consoleOpen || step === "failed" ? "hide log" : "show log"}
                <ChevronDown className={cn("size-3.5 transition-transform", (consoleOpen || step === "failed") && "rotate-180")} />
              </button>
            </div>
            {consoleOpen || step === "failed" ? (
              <div className="mt-2.5">{consoleBox("h-40")}</div>
            ) : (
              <p
                className={cn(
                  "mt-1.5 truncate font-mono text-xs",
                  step === "done" && job === "write" ? "text-emerald-300" : "text-muted-foreground",
                )}
              >
                {step === "done" && job === "write" ? "done. restart the radio." : log.length ? log[log.length - 1] : "ready."}
              </p>
            )}
          </div>,
          dock,
        )
      )}
    </div>
  );
}
