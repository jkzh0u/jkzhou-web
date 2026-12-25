// The RT-950 Pro's Bluetooth module (BT513) as a serial port, over Web
// Bluetooth: what is written to its one characteristic comes out at the
// radio's serial port, and the other way round.

import type { SerialPortLike } from "./cskburn";

const SERVICE = 0xffe0;
const DATA = 0xffe1;
/** The module's own commands. Undocumented: this one was found by others */
const CONTROL = 0xff31;
/** The module's serial port to 115200 baud, until it loses power */
const FAST = "3F3F3F3F022E171D5E57252F57136256044B2342";
/** The most the module takes in one write, and how long that takes at 9600 */
const CHUNK = 20;
const CHUNK_MS = 25;

/* What is used of Web Bluetooth, which TypeScript's library doesn't have */
interface Characteristic extends EventTarget {
  value?: DataView;
  properties: { writeWithoutResponse: boolean };
  startNotifications(): Promise<unknown>;
  writeValueWithResponse(data: BufferSource): Promise<void>;
  writeValueWithoutResponse(data: BufferSource): Promise<void>;
}
interface Service {
  getCharacteristic(uuid: number): Promise<Characteristic>;
}
interface Device extends EventTarget {
  gatt?: {
    connected: boolean;
    connect(): Promise<{ getPrimaryService(uuid: number): Promise<Service> }>;
    disconnect(): void;
  };
}
interface BluetoothLike {
  requestDevice(options: { acceptAllDevices: true; optionalServices: number[] }): Promise<Device>;
}

export function webBluetooth(): BluetoothLike | null {
  const nav = typeof navigator !== "undefined" ? (navigator as unknown as { bluetooth?: BluetoothLike }) : null;
  return nav?.bluetooth ?? null;
}

/** What went wrong, in words for the page */
export function explainBluetoothError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotFoundError") {
    // Chrome says this both for a closed list and for no such service
    return e instanceof Error && /service|characteristic/i.test(e.message)
      ? "that device isn't an RT-950 Pro: it has none of its Bluetooth services."
      : "no radio picked. if it isn't in the list, turn Bluetooth on in the radio (Settings, General) and on this computer.";
  }
  if (name === "SecurityError") return "this site isn't allowed to use Bluetooth. allow it in the site settings (the icon left of the address), then try again.";
  if (name === "NetworkError") return "the radio didn't answer over Bluetooth. is it close by, on, and not connected to a phone?";
  return `error: ${e instanceof Error ? e.message : String(e)}`;
}

export class BluetoothPort implements SerialPortLike {
  readable: ReadableStream<Uint8Array> | null = null;
  writable: WritableStream<Uint8Array> | null = null;
  private service: Service | null = null;
  private closed = false;
  private device: Device;

  constructor(device: Device) {
    this.device = device;
  }

  /** The browser's list of devices. The radio doesn't say what it offers, so it can't be filtered */
  static async pick(bluetooth: BluetoothLike): Promise<BluetoothPort> {
    return new BluetoothPort(await bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [SERVICE] }));
  }

  async open() {
    const gatt = this.device.gatt;
    if (!gatt) throw new Error("this device has no Bluetooth services");
    try {
      const server = await gatt.connect();
      this.service = await server.getPrimaryService(SERVICE);
      const data = await this.service.getCharacteristic(DATA);
      this.readable = new ReadableStream<Uint8Array>({
        start: (out) => {
          data.addEventListener("characteristicvaluechanged", () => {
            const v = data.value;
            if (v && !this.closed) out.enqueue(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) as ArrayBuffer));
          });
          this.device.addEventListener(
            "gattserverdisconnected",
            () => {
              if (!this.closed) out.error(new Error("disconnected"));
            },
            { once: true },
          );
        },
      });
      this.writable = new WritableStream<Uint8Array>({
        write: async (bytes) => {
          for (let at = 0; at < bytes.length; at += CHUNK) {
            const piece = bytes.slice(at, at + CHUNK);
            if (data.properties.writeWithoutResponse) await data.writeValueWithoutResponse(piece);
            else await data.writeValueWithResponse(piece);
            await new Promise((r) => setTimeout(r, CHUNK_MS));
          }
        },
      });
      await data.startNotifications();
    } catch (e) {
      gatt.disconnect();
      throw e;
    }
  }

  /** The module's side of 115200 baud (the radio's: "@b 115200") */
  async fast() {
    const control = await this.service!.getCharacteristic(CONTROL);
    await control.writeValueWithResponse(Uint8Array.from(FAST.match(/../g)!, (h) => parseInt(h, 16)));
  }

  async close() {
    this.closed = true;
    this.device.gatt?.disconnect();
  }
}
