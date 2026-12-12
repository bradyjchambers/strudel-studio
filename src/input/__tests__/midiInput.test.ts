import { describe, expect, it, vi } from 'vitest';
import {
  MIDI_UNSUPPORTED_MESSAGE,
  MidiInputManager,
  computeMedianLatencyOffsetMs,
  getDefaultAutoLatencyMs,
  isWebMidiSupported,
  mapMidiNoteToNoteEvent,
  parseMidiMessage,
  parseMidiMessageForRole,
  type ParsedMidiMessage,
} from '../midiInput';

interface FakeMidiInput {
  id: string;
  name: string;
  manufacturer?: string;
  state: MIDIPortDeviceState;
  onmidimessage: ((event: MIDIMessageEvent) => void) | null;
}

function createFakeMidiAccess(initialInputs: FakeMidiInput[]) {
  const inputMap = new Map<string, FakeMidiInput>(
    initialInputs.map((inp) => [inp.id, inp]),
  );

  const access = {
    inputs: {
      forEach(cb: (input: MIDIInput, key: string, map: MIDIInputMap) => void) {
        inputMap.forEach((inp, key) => {
          cb(inp as unknown as MIDIInput, key, this as unknown as MIDIInputMap);
        });
      },
    } as unknown as MIDIInputMap,
    onstatechange: null as ((ev: MIDIConnectionEvent) => void) | null,
    _inputMap: inputMap,
    triggerStateChange() {
      this.onstatechange?.({} as MIDIConnectionEvent);
    },
  };

  return access;
}

describe('midiInput', () => {
  describe('isWebMidiSupported', () => {
    it('reflects availability of navigator.requestMIDIAccess', () => {
      const originalNav = globalThis.navigator;
      try {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: {},
        });
        expect(isWebMidiSupported()).toBe(false);

        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: { requestMIDIAccess: vi.fn() },
        });
        expect(isWebMidiSupported()).toBe(true);
      } finally {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: originalNav,
        });
      }
    });
  });

  describe('parseMidiMessage', () => {
    it('parses noteon (0x90..0x9F, vel > 0) across all channels', () => {
      for (let ch = 0; ch < 16; ch += 1) {
        const res = parseMidiMessage(new Uint8Array([0x90 | ch, 60, 127]), 1234.5);
        expect(res).toEqual({
          kind: 'on',
          note: 60,
          velocity: 1,
          channel: ch,
          timestamp: 1234.5,
        });
      }

      const halfVel = parseMidiMessage([0x92, 48, 64], 500);
      expect(halfVel).toEqual({
        kind: 'on',
        note: 48,
        velocity: 64 / 127,
        channel: 2,
        timestamp: 500,
      });
    });

    it('parses noteoff from 0x80..0x8F and from 0x90..0x9F with velocity 0', () => {
      expect(parseMidiMessage(new Uint8Array([0x80, 60, 0]), 200)).toEqual({
        kind: 'off',
        note: 60,
        velocity: 0,
        channel: 0,
        timestamp: 200,
      });

      expect(parseMidiMessage(new Uint8Array([0x85, 64, 64]), 210)).toEqual({
        kind: 'off',
        note: 64,
        velocity: 64 / 127,
        channel: 5,
        timestamp: 210,
      });

      expect(parseMidiMessage(new Uint8Array([0x9f, 72, 0]), 220)).toEqual({
        kind: 'off',
        note: 72,
        velocity: 0,
        channel: 15,
        timestamp: 220,
      });
    });

    it('parses CC64 sustain held (>= 64) and released (< 64) on all channels', () => {
      expect(parseMidiMessage([0xb0, 64, 64], 300)).toEqual({
        kind: 'sustain',
        held: true,
        timestamp: 300,
        source: 'midi',
      });
      expect(parseMidiMessage([0xba, 64, 127], 310)).toEqual({
        kind: 'sustain',
        held: true,
        timestamp: 310,
        source: 'midi',
      });
      expect(parseMidiMessage([0xbf, 64, 63], 320)).toEqual({
        kind: 'sustain',
        held: false,
        timestamp: 320,
        source: 'midi',
      });
      expect(parseMidiMessage([0xb0, 64, 0], 330)).toEqual({
        kind: 'sustain',
        held: false,
        timestamp: 330,
        source: 'midi',
      });
    });

    it('ignores unsupported CCs, realtime clock, and malformed buffers', () => {
      expect(parseMidiMessage([0xb0, 1, 100], 100)).toBeNull();
      expect(parseMidiMessage([0xf8], 100)).toBeNull();
      expect(parseMidiMessage([0x90, 60], 100)).toBeNull();
      expect(parseMidiMessage(null, 100)).toBeNull();
    });
  });

  describe('mapMidiNoteToNoteEvent & parseMidiMessageForRole', () => {
    it('maps MIDI notes 36..51 to padIndex 0..15 for drums, percussion, and sampler', () => {
      for (const role of ['drums', 'percussion', 'sampler'] as const) {
        expect(
          mapMidiNoteToNoteEvent(
            { kind: 'on', note: 36, velocity: 0.8, timestamp: 10 },
            role,
          ),
        ).toEqual({
          kind: 'on',
          padIndex: 0,
          velocity: 0.8,
          timestamp: 10,
          source: 'midi',
        });

        expect(
          mapMidiNoteToNoteEvent(
            { kind: 'off', note: 51, velocity: 0, timestamp: 20 },
            role,
          ),
        ).toEqual({
          kind: 'off',
          padIndex: 15,
          velocity: 0,
          timestamp: 20,
          source: 'midi',
        });

        expect(
          mapMidiNoteToNoteEvent(
            { kind: 'on', note: 35, velocity: 0.8, timestamp: 10 },
            role,
          ),
        ).toBeNull();
        expect(
          mapMidiNoteToNoteEvent(
            { kind: 'on', note: 52, velocity: 0.8, timestamp: 10 },
            role,
          ),
        ).toBeNull();
      }
    });

    it('passes direct MIDI note numbers for melodic roles', () => {
      for (const role of ['bass', 'lead', 'chords', 'pad', 'arp'] as const) {
        expect(
          parseMidiMessageForRole([0x90, 60, 100], role, 55),
        ).toEqual({
          kind: 'on',
          note: 60,
          velocity: 100 / 127,
          timestamp: 55,
          source: 'midi',
        });
      }
    });

    it('passes SustainEvent through parseMidiMessageForRole regardless of role', () => {
      expect(parseMidiMessageForRole([0xb0, 64, 127], 'drums', 99)).toEqual({
        kind: 'sustain',
        held: true,
        timestamp: 99,
        source: 'midi',
      });
    });
  });

  describe('computeMedianLatencyOffsetMs', () => {
    it('computes rounded median for odd, even, unsorted, and negative offsets', () => {
      expect(computeMedianLatencyOffsetMs([])).toBe(0);
      expect(computeMedianLatencyOffsetMs([140])).toBe(140);
      expect(computeMedianLatencyOffsetMs([160, 120, 140])).toBe(140);
      expect(computeMedianLatencyOffsetMs([118, 132, 124, 150, 128, 126, 140, 130])).toBe(129);
      expect(computeMedianLatencyOffsetMs([-30, -10, 10, 30])).toBe(0);
      expect(computeMedianLatencyOffsetMs([-40, -20, -10])).toBe(-20);
      expect(computeMedianLatencyOffsetMs([Number.NaN, 100, Number.POSITIVE_INFINITY, 120])).toBe(
        110,
      );
    });
  });

  describe('getDefaultAutoLatencyMs', () => {
    it('uses (outputLatency + baseLatency) * 1000 when positive, else 150 ms', () => {
      expect(getDefaultAutoLatencyMs(null)).toBe(150);
      expect(
        getDefaultAutoLatencyMs({ outputLatency: 0, baseLatency: 0 } as AudioContext),
      ).toBe(150);
      expect(
        getDefaultAutoLatencyMs({ outputLatency: 0.032, baseLatency: 0.01 } as AudioContext),
      ).toBe(42);
      expect(
        getDefaultAutoLatencyMs({ outputLatency: 0.6, baseLatency: 0.1 } as AudioContext),
      ).toBe(400);
    });
  });

  describe('MidiInputManager', () => {
    it('reports unsupported message when Web MIDI is unavailable', async () => {
      const originalNav = globalThis.navigator;
      try {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: {},
        });
        const mgr = new MidiInputManager({
          getPreferredDeviceId: () => undefined,
          setPreferredDeviceId: vi.fn(),
        });
        expect(mgr.isSupported()).toBe(false);
        const st = await mgr.connect();
        expect(st.supported).toBe(false);
        expect(st.status).toBe('unsupported');
        expect(st.error).toBe(MIDI_UNSUPPORTED_MESSAGE);
      } finally {
        Object.defineProperty(globalThis, 'navigator', {
          configurable: true,
          value: originalNav,
        });
      }
    });

    it('enumerates devices, persists midiDeviceId, routes messages, and hot-plug reconnects', async () => {
      const devA: FakeMidiInput = {
        id: 'midi-a',
        name: 'Launchpad Mini',
        state: 'connected',
        onmidimessage: null,
      };
      const devB: FakeMidiInput = {
        id: 'midi-b',
        name: 'Keystep 37',
        state: 'connected',
        onmidimessage: null,
      };

      const access = createFakeMidiAccess([devA, devB]);
      let savedPref: string | undefined = 'midi-b';

      const mgr = new MidiInputManager({
        requestMIDIAccess: vi.fn(async () => access as unknown as MIDIAccess),
        getPreferredDeviceId: () => savedPref,
        setPreferredDeviceId: (id) => {
          savedPref = id;
        },
      });

      const received: ParsedMidiMessage[] = [];
      mgr.subscribeMessages((m) => received.push(m));

      const connectedState = await mgr.connect();
      expect(connectedState.status).toBe('connected');
      expect(connectedState.activeDeviceId).toBe('midi-b');
      expect(connectedState.activeDeviceName).toBe('Keystep 37');
      expect(connectedState.devices.map((d) => d.id)).toEqual(['midi-a', 'midi-b']);
      expect(devB.onmidimessage).not.toBeNull();
      expect(devA.onmidimessage).toBeNull();

      // Deliver MIDI message on active device
      devB.onmidimessage?.({
        data: new Uint8Array([0x90, 60, 100]),
        timeStamp: 420,
      } as unknown as MIDIMessageEvent);
      expect(received).toHaveLength(1);
      expect(received[0]).toEqual({
        kind: 'on',
        note: 60,
        velocity: 100 / 127,
        channel: 0,
        timestamp: 420,
      });

      // Switch to devA and verify persistence + detachment of devB
      const switched = mgr.selectDevice('midi-a');
      expect(switched.activeDeviceId).toBe('midi-a');
      expect(savedPref).toBe('midi-a');
      expect(devB.onmidimessage).toBeNull();
      expect(devA.onmidimessage).not.toBeNull();

      // Simulate unplugging devA
      devA.state = 'disconnected';
      access.triggerStateChange();
      expect(mgr.getState().status).toBe('disconnected');
      expect(mgr.getState().activeDeviceId).toBeNull();
      expect(savedPref).toBe('midi-a');

      // Simulate hot-plugging devA back in -> auto-reconnects
      devA.state = 'connected';
      access.triggerStateChange();
      expect(mgr.getState().status).toBe('connected');
      expect(mgr.getState().activeDeviceId).toBe('midi-a');
      expect(mgr.getState().activeDeviceName).toBe('Launchpad Mini');
      expect(devA.onmidimessage).not.toBeNull();
    });
  });
});
