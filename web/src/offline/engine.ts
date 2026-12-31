// Calls crates/offline. Text goes in and out through the memory of the module.
import type { ServerMsg } from '../net/protocol';

interface Exports {
  memory: WebAssembly.Memory;
  input(len: number): number;
  output(): number;
  send(now: number): number;
  tick(now: number): number;
  pause(now: number): void;
  wake(now: number): number;
  save(): number;
  restore(): number;
}

// `wake` is the time of the next tick.
export interface Reply {
  messages: ServerMsg[];
  wake: number | null;
}

export class Engine {
  private constructor(private readonly wasm: Exports) {}

  static async load(bytes: BufferSource): Promise<Engine> {
    let memory: WebAssembly.Memory;
    const random = (ptr: number, len: number) => {
      crypto.getRandomValues(new Uint8Array(memory.buffer, ptr, len));
    };
    const { instance } = await WebAssembly.instantiate(bytes, { env: { random } });
    const wasm = instance.exports as unknown as Exports;
    memory = wasm.memory;
    return new Engine(wasm);
  }

  // All times are in milliseconds and must not go back.
  send(now: number, text: string): Reply {
    this.write(text);
    return this.reply(this.wasm.send(now));
  }

  tick(now: number): Reply {
    return this.reply(this.wasm.tick(now));
  }

  pause(now: number): void {
    this.wasm.pause(now);
  }

  wake(now: number): Reply {
    return this.reply(this.wasm.wake(now));
  }

  save(): string | null {
    return this.read(this.wasm.save()) || null;
  }

  restore(text: string): boolean {
    this.write(text);
    return this.wasm.restore() === 1;
  }

  private reply(len: number): Reply {
    return JSON.parse(this.read(len)) as Reply;
  }

  private write(text: string): void {
    const bytes = new TextEncoder().encode(text);
    const ptr = this.wasm.input(bytes.length);
    new Uint8Array(this.wasm.memory.buffer, ptr, bytes.length).set(bytes);
  }

  private read(len: number): string {
    return new TextDecoder().decode(new Uint8Array(this.wasm.memory.buffer, this.wasm.output(), len));
  }
}
