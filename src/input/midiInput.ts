import { loadPrefs, updatePrefs } from '../storage/prefs';
import type { Role } from '../types/studio';
import { isPadPerformRole, type NoteEvent, type SustainEvent } from './noteEvents';

export interface MidiInputDeviceInfo {
  id: string;
  name: string;
  manufacturer?: string;
  state: string;
}

export interface RawMidiNoteMessage {
  kind: 'on' | 'off';
  note: number;
  velocity: number;
  channel: number;
  timestamp: number;
}

export type ParsedMidiMessage = RawMidiNoteMessage | SustainEvent;

export type MidiConnectionStatus =
  | 'unsupported'
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface MidiConnectionState {
  supported: boolean;
  status: MidiConnectionStatus;
  devices: MidiInputDeviceInfo[];
  activeDeviceId: string | null;
  activeDeviceName: string | null;
  error: string | null;
}

export interface MidiInputManagerOptions {
  requestMIDIAccess?: (options?: MIDIOptions) => Promise<MIDIAccess>;
  getPreferredDeviceId?: () => string | undefined;
  setPreferredDeviceId?: (deviceId: string | undefined) => void;
}

export const MIDI_UNSUPPORTED_MESSAGE = 'MIDI needs Chrome or Edge';
export const MIN_PAD_MIDI_NOTE = 36;
export const MAX_PAD_MIDI_NOTE = 51;

/** Returns true when the browser exposes the Web MIDI API (`navigator.requestMIDIAccess`). */
export function isWebMidiSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.requestMIDIAccess === 'function'
  );
}

/**
 * Parses a raw MIDI channel message byte buffer across all 16 MIDI channels into:
 * - `noteon` (`0x90..0x9F`, velocity > 0)
 * - `noteoff` (`0x80..0x8F` or `0x90..0x9F` with velocity === 0)
 * - CC64 sustain (`0xB0..0xBF`, controller 64, value >= 64 held / < 64 released)
 * Returns `null` for unsupported or incomplete MIDI messages.
 */
export function parseMidiMessage(
  data: Uint8Array | ArrayLike<number> | null | undefined,
  timestamp = performance.now(),
): ParsedMidiMessage | null {
  if (!data || data.length < 3) {
    return null;
  }

  const status = data[0] & 0xff;
  const msgType = status & 0xf0;
  const channel = status & 0x0f;
  const data1 = data[1] & 0x7f;
  const data2 = data[2] & 0x7f;

  if (msgType === 0x90) {
    if (data2 > 0) {
      return {
        kind: 'on',
        note: data1,
        velocity: data2 / 127,
        channel,
        timestamp,
      };
    }
    return {
      kind: 'off',
      note: data1,
      velocity: 0,
      channel,
      timestamp,
    };
  }

  if (msgType === 0x80) {
    return {
      kind: 'off',
      note: data1,
      velocity: data2 / 127,
      channel,
      timestamp,
    };
  }

  if (msgType === 0xb0 && data1 === 64) {
    return {
      kind: 'sustain',
      held: data2 >= 64,
      timestamp,
      source: 'midi',
    };
  }

  return null;
}

/**
 * Maps a parsed MIDI note message into a Perform Mode `NoteEvent` for the given frame role.
 * - Pad roles (`drums`, `percussion`, `sampler`): MIDI notes `36..51` -> `padIndex` `0..15` (returns `null` outside `36..51`).
 * - Melodic roles (`bass`, `lead`, `chords`, `pad`, `arp`, `texture`): direct MIDI note numbers.
 */
export function mapMidiNoteToNoteEvent(
  msg: Pick<RawMidiNoteMessage, 'kind' | 'note' | 'velocity' | 'timestamp'>,
  role: Role,
): NoteEvent | null {
  if (role === 'custom') {
    return null;
  }

  if (isPadPerformRole(role)) {
    if (msg.note < MIN_PAD_MIDI_NOTE || msg.note > MAX_PAD_MIDI_NOTE) {
      return null;
    }
    return {
      kind: msg.kind,
      padIndex: msg.note - MIN_PAD_MIDI_NOTE,
      velocity: msg.velocity,
      timestamp: msg.timestamp,
      source: 'midi',
    };
  }

  return {
    kind: msg.kind,
    note: msg.note,
    velocity: msg.velocity,
    timestamp: msg.timestamp,
    source: 'midi',
  };
}

/**
 * Convenience helper that parses raw MIDI bytes and maps note messages for `role` in one step.
 */
export function parseMidiMessageForRole(
  data: Uint8Array | ArrayLike<number> | null | undefined,
  role: Role,
  timestamp = performance.now(),
): NoteEvent | SustainEvent | null {
  const parsed = parseMidiMessage(data, timestamp);
  if (!parsed) return null;
  if (parsed.kind === 'sustain') return parsed;
  return mapMidiNoteToNoteEvent(parsed, role);
}

/**
 * Computes the rounded median offset in milliseconds from a list of tap-test offsets.
 * Returns `0` when no finite offsets are provided.
 */
export function computeMedianLatencyOffsetMs(offsets: readonly number[]): number {
  const clean = offsets.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length === 0) return 0;
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;
  const rounded = Math.round(median);
  return rounded === 0 ? 0 : rounded;
}

/**
 * Returns the default hardware latency estimate in ms:
 * `(ctx.outputLatency + ctx.baseLatency) * 1000` when positive, otherwise `150`.
 */
export function getDefaultAutoLatencyMs(ctx: AudioContext | null): number {
  if (ctx) {
    const out =
      typeof ctx.outputLatency === 'number' && Number.isFinite(ctx.outputLatency)
        ? ctx.outputLatency
        : 0;
    const base =
      typeof ctx.baseLatency === 'number' && Number.isFinite(ctx.baseLatency)
        ? ctx.baseLatency
        : 0;
    const totalMs = Math.round((out + base) * 1000);
    if (totalMs > 0) {
      return Math.max(-200, Math.min(400, totalMs));
    }
  }
  return 150;
}

function collectConnectedInputs(access: MIDIAccess): MIDIInput[] {
  const inputs: MIDIInput[] = [];
  access.inputs.forEach((input) => {
    if (input && input.state !== 'disconnected') {
      inputs.push(input);
    }
  });
  return inputs;
}

function toDeviceInfo(input: MIDIInput): MidiInputDeviceInfo {
  return {
    id: input.id,
    name: input.name?.trim() || `MIDI Device (${input.id})`,
    ...(input.manufacturer ? { manufacturer: input.manufacturer } : {}),
    state: input.state,
  };
}

/**
 * Manages Web MIDI access, device enumeration, `onstatechange` hot-plug auto-reconnect,
 * and `strudel_studio_prefs_v1` persistence for the preferred `midiDeviceId`.
 */
export class MidiInputManager {
  private readonly customRequestAccess?: (options?: MIDIOptions) => Promise<MIDIAccess>;
  private readonly getPreferredDeviceId: () => string | undefined;
  private readonly setPreferredDeviceId: (deviceId: string | undefined) => void;

  private access: MIDIAccess | null = null;
  private activeInput: MIDIInput | null = null;
  private preferredDeviceId: string | undefined;
  private state: MidiConnectionState;

  private stateListeners = new Set<(state: MidiConnectionState) => void>();
  private messageListeners = new Set<(msg: ParsedMidiMessage) => void>();

  constructor(options: MidiInputManagerOptions = {}) {
    this.customRequestAccess = options.requestMIDIAccess;
    this.getPreferredDeviceId =
      options.getPreferredDeviceId ?? (() => loadPrefs().input.midiDeviceId);
    this.setPreferredDeviceId =
      options.setPreferredDeviceId ??
      ((deviceId) => {
        updatePrefs({ input: { midiDeviceId: deviceId } });
      });

    this.preferredDeviceId = this.getPreferredDeviceId();
    const supported = this.isSupported();
    this.state = {
      supported,
      status: supported ? 'disconnected' : 'unsupported',
      devices: [],
      activeDeviceId: null,
      activeDeviceName: null,
      error: supported ? null : MIDI_UNSUPPORTED_MESSAGE,
    };
  }

  public isSupported(): boolean {
    return typeof this.customRequestAccess === 'function' || isWebMidiSupported();
  }

  public getState(): MidiConnectionState {
    return {
      ...this.state,
      devices: this.state.devices.map((d) => ({ ...d })),
    };
  }

  public subscribeState(listener: (state: MidiConnectionState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.getState());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public subscribeMessages(listener: (msg: ParsedMidiMessage) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  public async connect(): Promise<MidiConnectionState> {
    if (!this.isSupported()) {
      this.updateState({
        supported: false,
        status: 'unsupported',
        devices: [],
        activeDeviceId: null,
        activeDeviceName: null,
        error: MIDI_UNSUPPORTED_MESSAGE,
      });
      return this.getState();
    }

    this.preferredDeviceId = this.getPreferredDeviceId() ?? this.preferredDeviceId;
    this.updateState({
      ...this.state,
      supported: true,
      status: 'connecting',
      error: null,
    });

    try {
      const requestFn =
        this.customRequestAccess ??
        ((opts?: MIDIOptions) => navigator.requestMIDIAccess(opts));
      const access = await requestFn({ sysex: false });
      this.detachActiveInput();
      if (this.access && this.access !== access) {
        this.access.onstatechange = null;
      }
      this.access = access;
      access.onstatechange = () => {
        this.syncInputsFromAccess(false);
      };
      this.syncInputsFromAccess(true);
      return this.getState();
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to access MIDI devices';
      this.updateState({
        supported: true,
        status: 'error',
        devices: [],
        activeDeviceId: null,
        activeDeviceName: null,
        error: message,
      });
      return this.getState();
    }
  }

  public selectDevice(deviceId: string | null): MidiConnectionState {
    if (!deviceId) {
      this.preferredDeviceId = undefined;
      this.setPreferredDeviceId(undefined);
      this.detachActiveInput();
      this.updateState({
        ...this.state,
        status: 'disconnected',
        activeDeviceId: null,
        activeDeviceName: null,
        error: null,
      });
      return this.getState();
    }

    this.preferredDeviceId = deviceId;
    this.setPreferredDeviceId(deviceId);

    if (!this.access) {
      return this.getState();
    }

    const inputs = collectConnectedInputs(this.access);
    const target = inputs.find((inp) => inp.id === deviceId);
    if (target) {
      this.attachInput(target);
      this.updateState({
        supported: true,
        status: 'connected',
        devices: inputs.map(toDeviceInfo),
        activeDeviceId: target.id,
        activeDeviceName: toDeviceInfo(target).name,
        error: null,
      });
    } else {
      this.detachActiveInput();
      this.updateState({
        supported: true,
        status: 'disconnected',
        devices: inputs.map(toDeviceInfo),
        activeDeviceId: null,
        activeDeviceName: null,
        error: null,
      });
    }
    return this.getState();
  }

  public disconnect(): void {
    this.detachActiveInput();
    if (this.access) {
      this.access.onstatechange = null;
      this.access = null;
    }
    const supported = this.isSupported();
    this.updateState({
      supported,
      status: supported ? 'disconnected' : 'unsupported',
      devices: [],
      activeDeviceId: null,
      activeDeviceName: null,
      error: supported ? null : MIDI_UNSUPPORTED_MESSAGE,
    });
  }

  private syncInputsFromAccess(isInitialConnect: boolean): void {
    if (!this.access) return;

    const connectedInputs = collectConnectedInputs(this.access);
    const devices = connectedInputs.map(toDeviceInfo);

    // Verify if current active input is still connected
    if (this.activeInput) {
      const stillConnected = connectedInputs.find(
        (inp) => inp.id === this.activeInput?.id,
      );
      if (stillConnected) {
        this.updateState({
          supported: true,
          status: 'connected',
          devices,
          activeDeviceId: stillConnected.id,
          activeDeviceName: toDeviceInfo(stillConnected).name,
          error: null,
        });
        return;
      }
      this.detachActiveInput();
    }

    // Attempt to connect preferred device (supports hot-plug auto-reconnect)
    const preferredMatch = this.preferredDeviceId
      ? connectedInputs.find((inp) => inp.id === this.preferredDeviceId)
      : undefined;

    if (preferredMatch) {
      this.attachInput(preferredMatch);
      this.updateState({
        supported: true,
        status: 'connected',
        devices,
        activeDeviceId: preferredMatch.id,
        activeDeviceName: toDeviceInfo(preferredMatch).name,
        error: null,
      });
      return;
    }

    // On initial connect (or when no preferred device has been picked yet), attach first device
    if ((isInitialConnect || !this.preferredDeviceId) && connectedInputs.length > 0) {
      const fallback = connectedInputs[0];
      this.preferredDeviceId = fallback.id;
      this.setPreferredDeviceId(fallback.id);
      this.attachInput(fallback);
      this.updateState({
        supported: true,
        status: 'connected',
        devices,
        activeDeviceId: fallback.id,
        activeDeviceName: toDeviceInfo(fallback).name,
        error: null,
      });
      return;
    }

    this.updateState({
      supported: true,
      status: 'disconnected',
      devices,
      activeDeviceId: null,
      activeDeviceName: null,
      error: null,
    });
  }

  private attachInput(input: MIDIInput): void {
    if (this.activeInput === input && input.onmidimessage) {
      return;
    }
    this.detachActiveInput();
    this.activeInput = input;
    input.onmidimessage = (event: MIDIMessageEvent) => {
      const ts =
        typeof event.timeStamp === 'number' &&
        Number.isFinite(event.timeStamp) &&
        event.timeStamp > 0
          ? event.timeStamp
          : performance.now();
      const parsed = parseMidiMessage(event.data, ts);
      if (!parsed) return;
      this.messageListeners.forEach((listener) => listener(parsed));
    };
  }

  private detachActiveInput(): void {
    if (this.activeInput) {
      this.activeInput.onmidimessage = null;
      this.activeInput = null;
    }
  }

  private updateState(next: MidiConnectionState): void {
    this.state = next;
    const snap = this.getState();
    this.stateListeners.forEach((listener) => listener(snap));
  }
}

export const midiInputManager = new MidiInputManager();
