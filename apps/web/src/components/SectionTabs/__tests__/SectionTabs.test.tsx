import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SectionTabs } from '../SectionTabs';

import '@/services/i18n';

const tabs = [
  { label: 'Repositories', value: 'REPOSITORIES' },
  { label: 'Activity Log', value: 'ACTIVITY' }
] as const;

// happy-dom lays nothing out, so every element reports the geometry a test sets here.
const layout = { clientWidth: 0, offsetLeft: 0, offsetWidth: 0, scrollLeft: 0, scrollWidth: 0 };
const scrollTo = vi.fn();

const renderTabs = (value: (typeof tabs)[number]['value']) => {
  render(<SectionTabs data-testid="tabs" tabs={tabs} value={value} onValueChange={vi.fn()} />);
  return screen.getByTestId('tabs-scroller');
};

describe('SectionTabs', () => {
  beforeEach(() => {
    Object.assign(layout, { clientWidth: 0, offsetLeft: 0, offsetWidth: 0, scrollLeft: 0, scrollWidth: 0 });
    for (const key of Object.keys(layout) as (keyof typeof layout)[]) {
      Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get: () => layout[key] });
    }
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: scrollTo });
    scrollTo.mockClear();
  });

  afterEach(() => {
    cleanup();
    for (const key of [...Object.keys(layout), 'scrollTo']) {
      Reflect.deleteProperty(HTMLElement.prototype, key);
    }
  });

  it('should fade only the far edge while tabs are hidden past it, so the row reads as scrollable', () => {
    Object.assign(layout, { clientWidth: 200, scrollWidth: 300 });
    const { className } = renderTabs('REPOSITORIES');
    expect([className.includes('mask-r-from'), className.includes('mask-l-from')]).toEqual([true, false]);
  });

  it('should move the fade to the near edge once the row is scrolled to its end', () => {
    Object.assign(layout, { clientWidth: 200, scrollWidth: 300 });
    const scroller = renderTabs('REPOSITORIES');
    layout.scrollLeft = 100;
    fireEvent.scroll(scroller);
    expect([scroller.className.includes('mask-r-from'), scroller.className.includes('mask-l-from')]).toEqual([
      false,
      true
    ]);
  });

  it('should scroll a chosen tab cut off at the end of the row fully into it', () => {
    Object.assign(layout, { clientWidth: 200, offsetLeft: 150, offsetWidth: 100, scrollWidth: 300 });
    renderTabs('ACTIVITY');
    expect(scrollTo).toHaveBeenCalledWith({ behavior: 'smooth', left: 50 });
  });

  it('should scroll a tab into the row when it is chosen after the row was laid out', () => {
    Object.assign(layout, { clientWidth: 200, offsetWidth: 100, scrollWidth: 300 });
    const { rerender } = render(
      <SectionTabs data-testid="tabs" tabs={tabs} value="REPOSITORIES" onValueChange={vi.fn()} />
    );
    expect(scrollTo).not.toHaveBeenCalled();
    layout.offsetLeft = 150;
    rerender(<SectionTabs data-testid="tabs" tabs={tabs} value="ACTIVITY" onValueChange={vi.fn()} />);
    expect(scrollTo).toHaveBeenCalledWith({ behavior: 'smooth', left: 50 });
  });

  it('should scroll a chosen tab hidden before the start of the row back into it', () => {
    Object.assign(layout, { clientWidth: 200, offsetWidth: 100, scrollLeft: 100, scrollWidth: 300 });
    renderTabs('REPOSITORIES');
    expect(scrollTo).toHaveBeenCalledWith({ behavior: 'smooth', left: 0 });
  });

  it('should leave the row where it is when the chosen tab is already in view', () => {
    Object.assign(layout, { clientWidth: 200, offsetWidth: 100, scrollWidth: 300 });
    renderTabs('REPOSITORIES');
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('should mark only the current section as active', () => {
    render(<SectionTabs data-testid="tabs" tabs={tabs} value="ACTIVITY" onValueChange={vi.fn()} />);
    expect(screen.getByTestId('tabs-ACTIVITY').dataset.state).toBe('active');
    expect(screen.getByTestId('tabs-REPOSITORIES').dataset.state).toBe('inactive');
  });

  it('should set the labels in bold, so they read as headings for the sections below', () => {
    render(<SectionTabs data-testid="tabs" tabs={tabs} value="ACTIVITY" onValueChange={vi.fn()} />);
    expect(screen.getByTestId('tabs-REPOSITORIES').className).toContain('font-semibold');
  });

  it('should underline the active tab a shade brighter than the primary colour, so it stands out on a tinted card', () => {
    render(<SectionTabs data-testid="tabs" tabs={tabs} value="ACTIVITY" onValueChange={vi.fn()} />);
    expect(screen.getByTestId('tabs-ACTIVITY').className).toContain('dark:data-[state=active]:border-sky-500');
  });

  it('should report the chosen section, so the caller decides what to render', () => {
    const onValueChange = vi.fn();
    render(<SectionTabs data-testid="tabs" tabs={tabs} value="REPOSITORIES" onValueChange={onValueChange} />);

    // Radix tabs activate on mouse down, not click.
    fireEvent.mouseDown(screen.getByTestId('tabs-ACTIVITY'), { button: 0 });

    expect(onValueChange).toHaveBeenCalledWith('ACTIVITY');
  });
});
