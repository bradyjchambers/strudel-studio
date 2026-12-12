import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  VirtualList,
  buildPrefixOffsets,
  computeVirtualRange,
  findOffsetIndex,
} from '../ui/VirtualList';

interface TestRow {
  id: string;
  label: string;
  height: number;
}

function makeRows(count: number): TestRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `row-${idx}`,
    label: `Sound ${idx}`,
    height: idx % 10 === 0 ? 32 : 52,
  }));
}

describe('VirtualList', () => {
  it('computes variable-height prefix-sum offsets and binary-searches indices accurately', () => {
    const items = makeRows(2500);
    const offsets = buildPrefixOffsets(
      items,
      (item) => item.height,
      (item) => item.id,
    );

    expect(offsets).toHaveLength(2501);
    expect(offsets[0]).toBe(0);
    // First item has height 32 (idx 0 % 10 === 0), next 9 have height 52 => 32 + 9*52 = 500
    expect(offsets[10]).toBe(500);
    expect(offsets[2500]).toBe(250 * 500);

    expect(findOffsetIndex(offsets, 0)).toBe(0);
    expect(findOffsetIndex(offsets, 31)).toBe(0);
    expect(findOffsetIndex(offsets, 32)).toBe(1);
    expect(findOffsetIndex(offsets, 500)).toBe(10);
    expect(findOffsetIndex(offsets, 999999)).toBe(2499);
  });

  it('computes visible range with overscan = 8 across top, middle, and bottom scroll positions', () => {
    const items = makeRows(2500);
    const offsets = buildPrefixOffsets(
      items,
      (item) => item.height,
      (item) => item.id,
    );

    const topRange = computeVirtualRange(offsets, 0, 480, 8);
    expect(topRange.visibleStart).toBe(0);
    expect(topRange.visibleEnd).toBeLessThan(25);

    const midRange = computeVirtualRange(offsets, 50000, 480, 8);
    expect(midRange.startIndex).toBe(1000);
    expect(midRange.visibleStart).toBe(992);
    expect(midRange.visibleEnd - midRange.visibleStart + 1).toBeLessThan(40);
    expect(midRange.offsetTop).toBe(offsets[midRange.visibleStart]);

    const bottomRange = computeVirtualRange(offsets, offsets[2500], 480, 8);
    expect(bottomRange.visibleEnd).toBe(2499);
    expect(bottomRange.visibleEnd - bottomRange.visibleStart + 1).toBeLessThan(40);
  });

  it('renders only a small visible slice (< 60 DOM items) when given 2,500 items', () => {
    const items = makeRows(2500);
    const html = renderToStaticMarkup(
      <VirtualList
        items={items}
        estimateSize={(item) => item.height}
        getItemKey={(item) => item.id}
        renderItem={(item) => <div className="test-row">{item.label}</div>}
        initialHeight={480}
        overscan={8}
      />,
    );

    const matches = html.match(/data-virtual-index="/g) ?? [];
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.length).toBeLessThan(60);
    expect(html).toContain('Sound 0');
    expect(html).not.toContain('Sound 2499');
  });

  it('handles empty lists safely without crashing', () => {
    const html = renderToStaticMarkup(
      <VirtualList<TestRow>
        items={[]}
        estimateSize={(item) => item.height}
        getItemKey={(item) => item.id}
        renderItem={(item) => <div>{item.label}</div>}
      />,
    );
    expect(html).toContain('height:0px');
    expect(html.match(/data-virtual-index="/g)).toBeNull();
  });
});
