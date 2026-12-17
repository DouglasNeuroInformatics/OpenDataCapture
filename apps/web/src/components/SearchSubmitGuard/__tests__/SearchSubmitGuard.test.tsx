import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SearchSubmitGuard } from '@/components/SearchSubmitGuard/SearchSubmitGuard';

describe('SearchSubmitGuard', () => {
  afterEach(cleanup);

  it('should cancel the submit of a form inside it, so the page does not reload', () => {
    render(
      <SearchSubmitGuard>
        <form data-testid="form" />
      </SearchSubmitGuard>
    );
    // `fireEvent` returns false once a handler has called `preventDefault`.
    expect(fireEvent.submit(screen.getByTestId('form'))).toBe(false);
  });
});
