import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SelectSeriesCompletionAnimation } from '../SelectSeriesCompletionAnimation';

import '@/services/i18n';

const TESTID = 'animation-select';

const trigger = () => screen.getByTestId(TESTID);

const open = () => fireEvent.keyDown(trigger(), { key: 'Enter' });

const option = (value: string) => screen.getByTestId(`${TESTID}-option-${value}`);

describe('SelectSeriesCompletionAnimation', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should show the selected animation on the closed control', () => {
    render(<SelectSeriesCompletionAnimation data-testid={TESTID} value="fireworks" onSelect={vi.fn()} />);
    expect(trigger().textContent).toContain('Fireworks');
  });

  it('should offer every animation, ending with the one that draws nothing', () => {
    render(<SelectSeriesCompletionAnimation data-testid={TESTID} value="confetti" onSelect={vi.fn()} />);
    open();
    expect(screen.getAllByRole('option').map((item) => item.getAttribute('data-testid'))).toStrictEqual([
      `${TESTID}-option-confetti`,
      `${TESTID}-option-fireworks`,
      `${TESTID}-option-balloons`,
      `${TESTID}-option-ripple`,
      `${TESTID}-option-stars`,
      `${TESTID}-option-none`
    ]);
  });

  it('should refuse to open where the page it sits on is read-only', () => {
    render(<SelectSeriesCompletionAnimation disabled data-testid={TESTID} value="confetti" onSelect={vi.fn()} />);
    expect(trigger().hasAttribute('disabled')).toBe(true);
  });

  it('should report the chosen animation', () => {
    const onSelect = vi.fn();
    render(<SelectSeriesCompletionAnimation data-testid={TESTID} value="confetti" onSelect={onSelect} />);
    open();
    fireEvent.click(option('balloons'));
    expect(onSelect).toHaveBeenCalledWith('balloons');
  });

  it('should leave the inherit option out where the caller handles none, having nothing to defer to', () => {
    render(<SelectSeriesCompletionAnimation data-testid={TESTID} value="confetti" onSelect={vi.fn()} />);
    open();
    expect(screen.queryByTestId(`${TESTID}-option-inherit`)).toBeNull();
  });

  it('should show the inherit label while nothing is chosen, rather than an empty control', () => {
    render(
      <SelectSeriesCompletionAnimation
        data-testid={TESTID}
        inherit={{ label: 'Use the instance setting', onSelect: vi.fn() }}
        value={null}
        onSelect={vi.fn()}
      />
    );
    expect(trigger().textContent).toContain('Use the instance setting');
  });

  it('should report an inherited setting separately from a chosen animation', () => {
    const onInherit = vi.fn();
    const onSelect = vi.fn();
    render(
      <SelectSeriesCompletionAnimation
        data-testid={TESTID}
        inherit={{ label: 'Use the instance setting', onSelect: onInherit }}
        value="stars"
        onSelect={onSelect}
      />
    );
    open();
    fireEvent.click(option('inherit'));
    expect(onInherit).toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('should report a chosen animation where it also offers the inherit option', () => {
    const onInherit = vi.fn();
    const onSelect = vi.fn();
    render(
      <SelectSeriesCompletionAnimation
        data-testid={TESTID}
        inherit={{ label: 'Use the instance setting', onSelect: onInherit }}
        value={null}
        onSelect={onSelect}
      />
    );
    open();
    fireEvent.click(option('ripple'));
    expect(onSelect).toHaveBeenCalledWith('ripple');
    expect(onInherit).not.toHaveBeenCalled();
  });
});
