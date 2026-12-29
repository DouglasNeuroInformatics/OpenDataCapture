import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InstrumentInstructions } from '../InstrumentInstructions';

describe('InstrumentInstructions', () => {
  afterEach(cleanup);

  it('should render each instruction in its own paragraph, so full sentences are not run together', () => {
    render(<InstrumentInstructions instructions={['Read each question.', 'Answer honestly.']} />);
    expect(screen.getByText('Read each question.').tagName).toBe('P');
    expect(screen.getByText('Answer honestly.').tagName).toBe('P');
  });

  it('should render every copy of a repeated instruction, without giving two paragraphs one key', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<InstrumentInstructions instructions={['Take a break.', 'Take a break.']} />);
    expect(screen.getAllByText('Take a break.')).toHaveLength(2);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
