import { cloneElement } from 'react';
import type { ReactElement } from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LineGraph } from '../LineGraph';

import type { LineGraphLine } from '../LineGraph';

import '@/services/i18n';

vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: { displayTimeZone: 'UTC' } }) }));

// happy-dom computes no layout, so the container would measure 0x0 and recharts would draw nothing.
vi.mock('recharts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('recharts')>()),
  ResponsiveContainer: ({ children }: { children: ReactElement<{ height: number; width: number }> }) => {
    return cloneElement(children, { height: 400, width: 800 });
  }
}));

const data = [
  { score: 10, scoreError: 1, time: Date.UTC(2026, 0, 1, 12) },
  { score: 25, scoreError: 2, time: Date.UTC(2026, 0, 2, 12) },
  { score: 15, scoreError: 3, time: Date.UTC(2026, 0, 3, 12) }
];

type Line = LineGraphLine<typeof data>;

const scoreLine: Line = { name: 'Score', val: 'score' };

const renderGraph = (
  lines: Line[] = [scoreLine],
  xAxis: undefined | { key?: 'time'; label?: string } = { key: 'time' }
) => {
  const { container } = render(<LineGraph data={data} lines={lines} xAxis={xAxis} />);
  return container;
};

const lineCurves = (container: HTMLElement) => [...container.querySelectorAll('.recharts-line-curve')];

const xAxisTicks = (container: HTMLElement) => {
  return [...container.querySelectorAll('.recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value')].map(
    (tick) => tick.textContent
  );
};

/** Recharts handles a mouse move on the next animation frame, so wait for one before reading the tooltip. */
const hover = async (container: HTMLElement, { clientX, clientY }: { clientX: number; clientY: number }) => {
  fireEvent.mouseMove(container.querySelector('.recharts-wrapper')!, { clientX, clientY });
  const frame = Promise.withResolvers<void>();
  requestAnimationFrame(() => {
    frame.resolve();
  });
  await act(() => frame.promise);
};

describe('LineGraph', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('should label the x axis ticks with ISO dates, so time points read the same in every locale', () => {
    expect(xAxisTicks(renderGraph())).toContain('2026-01-02');
  });

  it('should show the x axis label beneath the axis', () => {
    const container = renderGraph([scoreLine], { key: 'time', label: 'Date of visit' });
    expect(container.querySelector('.recharts-label')?.textContent).toBe('Date of visit');
  });

  it('should still draw the lines when no x axis is configured', () => {
    expect(lineCurves(renderGraph([scoreLine], undefined))).toHaveLength(1);
  });

  it('should label the tooltip with the full date in the interface language', async () => {
    i18n.changeLanguage('fr');
    const container = renderGraph();
    await hover(container, { clientX: 420, clientY: 200 });
    expect(container.querySelector('.recharts-tooltip-label')?.textContent).toMatch(/^vendredi 2 janvier 2026/);
  });

  it('should list the hovered values in the tooltip in the order the lines are given, not alphabetically', async () => {
    const container = renderGraph([scoreLine, { name: 'Error', val: 'scoreError' }]);
    await hover(container, { clientX: 420, clientY: 200 });
    expect([...container.querySelectorAll('.recharts-tooltip-item-name')].map((item) => item.textContent)).toEqual([
      'Score',
      'Error'
    ]);
  });

  it('should name each line in the legend in the order the lines are given, not alphabetically', () => {
    const container = renderGraph([scoreLine, { name: 'Error', val: 'scoreError' }]);
    expect([...container.querySelectorAll('.recharts-legend-item-text')].map((item) => item.textContent)).toEqual([
      'Score',
      'Error'
    ]);
  });

  it('should draw a line in the light theme stroke color when none is given', () => {
    expect(lineCurves(renderGraph())[0]?.getAttribute('stroke')).toBe('#475569');
  });

  it('should draw a line in the dark theme stroke color when none is given, so it stays visible on a dark page', () => {
    window.localStorage.setItem('theme', 'dark');
    expect(lineCurves(renderGraph())[0]?.getAttribute('stroke')).toBe('#cbd5e1');
  });

  it('should draw a line in the stroke color it is given', () => {
    expect(lineCurves(renderGraph([{ ...scoreLine, stroke: '#ff0000' }]))[0]?.getAttribute('stroke')).toBe('#ff0000');
  });

  it('should draw straight segments between points by default', () => {
    expect(lineCurves(renderGraph())[0]?.getAttribute('d')).not.toContain('C');
  });

  it('should draw the curve type it is given', () => {
    expect(lineCurves(renderGraph([{ ...scoreLine, type: 'monotone' }]))[0]?.getAttribute('d')).toContain('C');
  });

  // Recharts draws error bars only once the line animation, driven by requestAnimationFrame, has finished.
  it('should draw error bars only for the lines given an error key', async () => {
    vi.useFakeTimers({
      toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date']
    });
    const container = renderGraph([
      { ...scoreLine, err: 'scoreError' },
      { name: 'Error', val: 'scoreError' }
    ]);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(container.querySelectorAll('.recharts-errorBars')).toHaveLength(1);
    expect(container.querySelectorAll('.recharts-errorBar')).toHaveLength(data.length);
  });
});
