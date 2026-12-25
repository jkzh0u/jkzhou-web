// Which radio is on the link, and what keeps it talking. The C62 sends by
// itself and says nothing of what it is. The RT-950 Pro shares its cable's
// socket with speaker microphones, so it sends only while asked: "@h" now
// and then (Super62 platform/targets/rt950/pclink_rt950.c). Its info has
// "radio=rt950".

export type RadioModel = "c62" | "rt950";
export const RADIO_NAMES: Record<RadioModel, string> = { c62: "C62", rt950: "RT-950 Pro" };

/** A C62 has long said something by now */
const LISTEN_MS = 1200;
const ASK_MS = 1000;
const KEEP_MS = 2000;
const FAST_BAUD = "115200";

export class KeepAlive {
  model: RadioModel | null = null;
  private opened: number;
  private asked = 0;
  private heard = false;
  private faster: "no" | "asked" | "done" = "no";

  private send: (command: string) => Promise<unknown>;
  private fast: (() => Promise<void>) | null;

  /**
   * @param send a command, without its "@"
   * @param fast over Bluetooth: sets the module's faster rate
   */
  constructor(send: (command: string) => Promise<unknown>, fast: (() => Promise<void>) | null, now: number) {
    this.send = send;
    this.fast = fast;
    this.opened = now;
  }

  /** Any packet from the radio */
  packet() {
    this.heard = true;
    // The RT-950 Pro's first is its info: any other first is a C62's
    this.model ??= "c62";
  }

  info(fields: Record<string, string>, now: number) {
    this.heard = true;
    this.model = fields.radio === "rt950" ? "rt950" : "c62";
    if (!this.fast || this.model !== "rt950" || this.faster === "done") return;
    if (this.faster === "no") {
      // At the module's own rate, 9600, it would be slow to look at
      this.faster = fields.bd === FAST_BAUD ? "done" : "asked";
      if (this.faster === "asked") void this.send(`b ${FAST_BAUD}`);
    } else if (fields.bd === FAST_BAUD) {
      // It has agreed, and waits for a command at the new rate
      this.faster = "done";
      this.asked = now;
      void this.fast()
        .then(() => this.send("h"))
        // Without it the radio goes back to 9600 by itself
        .catch(() => undefined);
    }
  }

  /** A few times a second */
  tick(now: number) {
    if (this.model === "c62") return;
    // Over Bluetooth it can only be an RT-950 Pro
    if (!this.heard && !this.fast && now - this.opened < LISTEN_MS) return;
    if (now - this.asked < (this.heard ? KEEP_MS : ASK_MS)) return;
    this.asked = now;
    void this.send("h");
  }
}
