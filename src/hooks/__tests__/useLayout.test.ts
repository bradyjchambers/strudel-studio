import { describe, expect, it } from 'vitest';
import { PANEL_LIMITS, type PanelPrefs } from '../../storage/prefs';
import {
  COMPACT_BREAKPOINT,
  clampPanelSize,
  computeNextPanelToggle,
} from '../useLayout';

function makePanels(overrides: Partial<PanelPrefs> = {}): PanelPrefs {
  return {
    browserOpen: true,
    codeOpen: false,
    rackOpen: true,
    stepEditorOpen: true,
    browserWidth: PANEL_LIMITS.browser.default,
    codeWidth: PANEL_LIMITS.code.default,
    rackHeight: PANEL_LIMITS.rack.default,
    ...overrides,
  };
}

describe('useLayout helpers', () => {
  it('defines the 1280px compact breakpoint', () => {
    expect(COMPACT_BREAKPOINT).toBe(1280);
  });

  it('clamps browser, code, and rack dimensions to PANEL_LIMITS and handles non-finite inputs', () => {
    expect(clampPanelSize('browser', 100)).toBe(220);
    expect(clampPanelSize('browser', 310)).toBe(310);
    expect(clampPanelSize('browser', 600)).toBe(420);
    expect(clampPanelSize('browser', Number.NaN)).toBe(280);

    expect(clampPanelSize('code', 150)).toBe(280);
    expect(clampPanelSize('code', 440)).toBe(440);
    expect(clampPanelSize('code', 800)).toBe(560);
    expect(clampPanelSize('code', Number.POSITIVE_INFINITY)).toBe(360);

    expect(clampPanelSize('rack', 80)).toBe(160);
    expect(clampPanelSize('rack', 300)).toBe(300);
    expect(clampPanelSize('rack', 999)).toBe(420);
    expect(clampPanelSize('rack', Number.NEGATIVE_INFINITY)).toBe(260);
  });

  it('toggles panels independently on desktop viewports', () => {
    const start = makePanels({ browserOpen: true, codeOpen: false, rackOpen: true, stepEditorOpen: true });

    const withCode = computeNextPanelToggle(start, 'code', false);
    expect(withCode.codeOpen).toBe(true);
    expect(withCode.browserOpen).toBe(true);

    const withoutBrowser = computeNextPanelToggle(withCode, 'browser', false);
    expect(withoutBrowser.browserOpen).toBe(false);
    expect(withoutBrowser.codeOpen).toBe(true);

    const withoutRack = computeNextPanelToggle(withoutBrowser, 'rack', false);
    expect(withoutRack.rackOpen).toBe(false);

    const withoutStepEditor = computeNextPanelToggle(withoutRack, 'stepEditor', false);
    expect(withoutStepEditor.stepEditorOpen).toBe(false);
  });

  it('enforces mutually exclusive Explorer and Code overlay drawers in compact mode', () => {
    const start = makePanels({ browserOpen: false, codeOpen: false });

    const openedBrowser = computeNextPanelToggle(start, 'browser', true);
    expect(openedBrowser.browserOpen).toBe(true);
    expect(openedBrowser.codeOpen).toBe(false);

    const openedCode = computeNextPanelToggle(openedBrowser, 'code', true);
    expect(openedCode.codeOpen).toBe(true);
    expect(openedCode.browserOpen).toBe(false);

    const reopenedBrowser = computeNextPanelToggle(openedCode, 'browser', true);
    expect(reopenedBrowser.browserOpen).toBe(true);
    expect(reopenedBrowser.codeOpen).toBe(false);

    const closedBrowser = computeNextPanelToggle(reopenedBrowser, 'browser', true);
    expect(closedBrowser.browserOpen).toBe(false);
    expect(closedBrowser.codeOpen).toBe(false);
  });

  it('toggles rack and stepEditor normally in compact mode without disturbing drawer states', () => {
    const start = makePanels({ browserOpen: true, codeOpen: false, rackOpen: true, stepEditorOpen: true });
    const afterRack = computeNextPanelToggle(start, 'rack', true);
    expect(afterRack.rackOpen).toBe(false);
    expect(afterRack.browserOpen).toBe(true);

    const afterStepEditor = computeNextPanelToggle(afterRack, 'stepEditor', true);
    expect(afterStepEditor.stepEditorOpen).toBe(false);
    expect(afterStepEditor.browserOpen).toBe(true);
  });
});
