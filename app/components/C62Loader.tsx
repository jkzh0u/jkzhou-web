"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { buildChannelList, checkImage, ListError, type BuildResult } from "@/lib/c62/chlist";
import { BurnError, CskBurner, explainSerialError, webSerial } from "@/lib/c62/cskburn";
import { emptyList, readList, writeList, type ChannelList } from "@/lib/c62/chlistModel";
import C62ListEditor, { listProblems } from "./C62ListEditor";
import { BTN, BTN_MAIN, BTN_PRIMARY, Badge, Card, INPUT, Segmented, Toggle } from "./C62Ui";
import { Button } from "@/app/components/ui/button";
import { Progress } from "@/app/components/ui/progress";
import { Separator } from "@/app/components/ui/separator";
import { Download, FolderOpen, HardDriveDownload, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CHANNELS_ADDR,
  DSP_ADDR,
  FIRMWARE_ADDR,
  FirmwareError,
  PARTITION_SIZE,
  checkFirmware,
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
type Job = "write" | "backup";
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
      r.skippedNxdn || r.skippedP25
        ? `${[r.skippedNxdn ? `${r.skippedNxdn} NXDN` : "", r.skippedP25 ? `${r.skippedP25} P25` : ""].filter(Boolean).join(" and ")} channels left out: the released firmware has no NXDN or P25 mode.`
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

/** Which page of the flasher: the firmware, or the channel list */
export type LoaderPart = "firmware" | "channels";

export default function C62Loader({ part }: { part: LoaderPart }) {
  const fwPage = part === "firmware";
  const [supported, setSupported] = useState<boolean | null>(null);

  const [fwSource, setFwSource] = useState<FirmwareSource>("none");
  const [release, setRelease] = useState<Release | null>(null);
  const [firmware, setFirmware] = useState<Firmware | null>(null);
  const [writeDsp, setWriteDsp] = useState(true);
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
  const [nxdn, setNxdn] = useState(true);
  const [ready, setReady] = useState<Ready | null>(null);
  /** Write the list along (on once there is one) */
  const [listOn, setListOn] = useState(true);
  const [error, setError] = useState("");

  const [step, setStep] = useState<Step>("idle");
  const [progress, setProgress] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [eta, setEta] = useState("");
  const [backup, setBackup] = useState<{ url: string; name: string } | null>(null);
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
    setStep("idle");
    if (source !== "release") return;
    setFwLoading(true);
    try {
      const image = await releaseFile("super62.bin");
      checkFirmware(image);
      if (fwChoice.current !== "release") return;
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
    } catch (e) {
      setError(`the table can't show this yet: ${e instanceof Error ? e.message : String(e)}`);
    }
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
    setError("");
    setReady(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (file.name.toLowerCase().endsWith(".bin")) {
      try {
        const n = checkImage(bytes);
        setText("");
        setTable(emptyList());
        setView("text");
        setReady({ image: bytes, summary: `${file.name}: a channel list image, ${n} channels, ${bytes.length} bytes.` });
      } catch (e) {
        setError(e instanceof ListError ? e.message : String(e));
      }
      return;
    }
    takeText(new TextDecoder().decode(bytes), file.name);
  };

  const clearList = () => {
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
  const listGoes = !fwPage && ready !== null && listOn;
  const nothing = !withFirmware && !listGoes;
  // A channel list alone can always be written again: only a firmware waits for the backup
  const canWrite = !busy && !fwLoading && fwReady && !nothing && (!listOn || !error) && (!withFirmware || backedUp);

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
  const writeLabel = busy && job === "write" ? "writing..." : fwPage ? "write the firmware" : "write the channel list";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] dark:[color-scheme:dark] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="min-w-0 space-y-6">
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
        {!fwPage && (
          <Card step={2} title="firmware" description="on the other page">
            <p className="max-w-3xl text-muted-foreground">
              this page writes only the channel list: the firmware and settings stay. to update the firmware, or back up
              the radio, use the firmware page.
            </p>
          </Card>
        )}
        </div>

        {!fwPage && (
        <Card
          step={3}
          title="channel list"
          description="fill in the table, or open a .h to edit. save it as .h to keep it. leave it empty to keep the radio's list."
          action={
            <Segmented
              label="list view"
              value={view}
              options={[
                ["table", "table"],
                ["text", "text (.h)"],
              ]}
              onChange={(v) => (v === "table" ? showTable() : setView("text"))}
            />
          }
        >
          <div className="-mx-5 -mt-4 mb-4 flex flex-wrap items-center gap-2 border-b px-5 py-3">
            <button type="button" onClick={() => loadExample("example.h")} className={BTN}>
              example list
            </button>
            <button type="button" onClick={() => loadExample("ttc_tetra.h")} className={BTN}>
              Toronto TTC list
            </button>
            <label className={BTN}>
              <FolderOpen className="size-3.5" />
              open a file
              <input type="file" accept=".h,.txt,.bin" className="sr-only" onChange={(e) => pickList(e.target.files?.[0])} />
            </label>
            {(text || ready || error) && (
              <button type="button" onClick={clearList} className={BTN}>
                clear
              </button>
            )}
            <Separator orientation="vertical" className="mx-1 hidden !h-6 sm:block" />
            <button type="button" disabled={!text} onClick={() => download(text, `${listName}.h`)} className={BTN}>
              <Download className="size-3.5" />
              save .h
            </button>
            <button
              type="button"
              disabled={!ready}
              onClick={() => ready && download(ready.image as BlobPart, `${listName}.bin`)}
              className={BTN}
            >
              <Download className="size-3.5" />
              save .bin
            </button>
            <Toggle
              checked={nxdn}
              onChange={(v) => {
                setNxdn(v);
                compile(text, v);
              }}
              className="ml-auto text-xs text-muted-foreground"
            >
              keep NXDN and P25 channels and names (turn off for firmware before 0.4.0)
            </Toggle>
          </div>
          {view === "table" && hadComments && (
            <p className="mb-3 text-muted-foreground">comments in your file aren&apos;t kept here.</p>
          )}
          {view === "table" && <C62ListEditor list={table} onChange={editTable} />}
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
        </Card>
        )}
      </div>

      <Card step={fwPage ? 3 : 4} title="write it" className="self-start lg:sticky lg:top-0">
        <div className="space-y-5">
          {fwPage && (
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
            {fwLoading && <p className="text-muted-foreground">fetching the release...</p>}
            {fwError && <p className="font-mono text-xs text-destructive">{fwError}</p>}
            {firmware && <p className="text-foreground">{firmware.summary}</p>}
          </section>
          )}

          {!fwPage && (
          <section className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">channel list</p>
            {error && listOn ? (
              <p className="text-destructive">has a problem: see the list on the left.</p>
            ) : ready ? (
              <Toggle checked={listOn} disabled={busy} onChange={setListOn}>
                write it: <span className="text-muted-foreground">{ready.summary}</span>
              </Toggle>
            ) : (
              <p className="text-muted-foreground">make or open a list on the left to write it.</p>
            )}
          </section>
          )}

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
              <p className="text-muted-foreground">{fwPage ? "pick a firmware." : "make or open a channel list."}</p>
            ) : (
              withFirmware && !backedUp && <p className="text-muted-foreground">tick the backup box first.</p>
            )}
            <p className="leading-relaxed text-muted-foreground">
              {withFirmware
                ? "about a minute, two with the DSP. keep this page open; if it stops, write it again from burn mode."
                : "a few seconds."}{" "}
              settings and calibration aren&apos;t touched.
            </p>
          </section>

          <Separator />

          <section>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground">console</p>
              <span className="flex items-center gap-2">
                {eta && <span className="text-xs text-muted-foreground">{eta}</span>}
                {step === "done" && <Badge tone="green">done</Badge>}
                {step === "failed" && <Badge tone="red">failed</Badge>}
                {busy && <Badge tone="amber">{percent}%</Badge>}
              </span>
            </div>
            <Progress value={percent} className="mt-2 h-1.5" />
            <div className="mt-3 h-56 overflow-y-auto rounded-md border bg-muted/30 p-3 font-mono text-xs leading-relaxed text-muted-foreground lg:h-72">
              {log.length === 0 && <p>ready.</p>}
              {log.map((line, i) => (
                <p key={i} className={step === "failed" && i === log.length - 1 ? "text-destructive" : ""}>
                  {line}
                </p>
              ))}
              <div ref={consoleEnd} />
            </div>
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
            <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
              uses the CSK6 burner from LISTENAI&apos;s{" "}
              <a href="https://github.com/LISTENAI/cskburn" className="underline underline-offset-2 hover:text-foreground">
                cskburn
              </a>{" "}
              (Apache-2.0). your files stay in your browser.
            </p>
          </section>
        </div>
      </Card>
    </div>
  );
}
