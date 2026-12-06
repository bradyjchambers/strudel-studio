declare module '@strudel/web' {
  export interface StrudelScheduler {
    now: () => number;
    getTime: () => number;
    cps: number;
    started?: boolean;
    stop?: () => void;
  }

  export interface StrudelRepl {
    scheduler: StrudelScheduler;
    evaluate: (code: string, autostart?: boolean) => Promise<unknown>;
    stop: () => void;
    setPattern: (pattern: unknown, autostart?: boolean) => Promise<void> | void;
  }

  export interface InitStrudelOptions {
    prebake?: () => Promise<unknown> | void;
    miniAllStrings?: boolean;
    audioContext?: AudioContext;
    latency?: number;
  }

  export function initStrudel(options?: InitStrudelOptions): Promise<StrudelRepl>;
  export function evaluate(code: string, autostart?: boolean): Promise<unknown>;
  export function hush(): void;
  export function samples(
    src: string | Record<string, string | string[]>,
    baseUrl?: string
  ): Promise<unknown>;
  export function registerSynthSounds(): Promise<unknown> | void;
  export function initAudio(options?: {
    disableWorklets?: boolean;
    maxPolyphony?: number;
    multiChannelOrbits?: boolean;
  }): Promise<void>;
  export function getAudioContext(): AudioContext;
  export function getSuperdoughAudioController(): {
    audioContext: AudioContext;
    output: { destinationGain: GainNode | null };
  };
  export function setSuperdoughAudioController(ctrl: unknown): unknown;
  export function superdough(
    value: Record<string, unknown>,
    time: number,
    duration: number,
    cps?: number,
    cycleDuration?: number
  ): Promise<void>;
  export const soundMap: { get: () => Record<string, unknown> };
}
