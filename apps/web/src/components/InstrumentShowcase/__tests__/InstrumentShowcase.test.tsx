import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { Language } from '@opendatacapture/schemas/core';
import type { TranslatedInstrumentInfo } from '@opendatacapture/schemas/instrument';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { InstrumentShowcase } from '../InstrumentShowcase';

// Initialises the shared libui translator, which the showcase's controls read on render.
import '@/services/i18n';

type InstrumentFixture = {
  id: string;
  kind: 'FORM' | 'INTERACTIVE' | 'SERIES';
  supportedLanguages: TranslatedInstrumentInfo['supportedLanguages'];
  tags: string[];
  title: string;
};

const createInstrument = ({
  id,
  kind,
  supportedLanguages,
  tags,
  title
}: InstrumentFixture): TranslatedInstrumentInfo => {
  const base = {
    __runtimeVersion: 1,
    details: { description: `${title} description`, license: 'Apache-2.0', title },
    id,
    language: 'en',
    supportedLanguages,
    tags
  } as const;
  return kind === 'SERIES' ? { ...base, kind, seriesItems: [] } : { ...base, internal: { edition: 1, name: id }, kind };
};

const beta = createInstrument({
  id: 'beta',
  kind: 'FORM',
  supportedLanguages: ['en', 'fr'],
  tags: ['Mood', 'Anxiety'],
  title: 'Beta Questionnaire'
});
const alpha = createInstrument({
  id: 'alpha',
  kind: 'INTERACTIVE',
  supportedLanguages: ['en'],
  tags: ['Memory'],
  title: 'Alpha Task'
});
const gamma = createInstrument({
  id: 'gamma',
  kind: 'SERIES',
  supportedLanguages: ['fr'],
  tags: ['Mood'],
  title: 'Gamma Series'
});

const instruments = [beta, gamma, alpha];

// `motion` caches the media query the first time a component reads it, so its hook is mocked instead.
const mocks = vi.hoisted(() => ({ prefersReducedMotion: false }));

vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: () => mocks.prefersReducedMotion
}));

const renderShowcase = (data: TranslatedInstrumentInfo[] = instruments) => {
  const onSelect = vi.fn();
  render(<InstrumentShowcase data={data} onSelect={onSelect} />);
  return onSelect;
};

/** The showcase offers a language per card only when it is told which languages are allowed. */
const renderWithLanguages = (allowedLanguages: Language[], data: TranslatedInstrumentInfo[] = instruments) => {
  const onSelect = vi.fn();
  render(<InstrumentShowcase allowedLanguages={allowedLanguages} data={data} onSelect={onSelect} />);
  return onSelect;
};

const cardIds = () => {
  return screen.getAllByTestId(/^instrument-card-/).map((card) => card.dataset.testid?.replace('instrument-card-', ''));
};

/** Even with animations skipped, an exiting card unmounts only once its exit settles. */
const expectCardIds = async (ids: string[]) => {
  await waitFor(() => expect(cardIds()).toEqual(ids));
};

const isHighlighted = (instrument: TranslatedInstrumentInfo) => {
  return screen.getByTestId(`instrument-card-${instrument.id}`).classList.contains('ring-2');
};

const pressKey = (key: string) => fireEvent.keyDown(screen.getByRole('searchbox'), { key });

const openFilter = (testId: string) => {
  fireEvent.keyDown(within(screen.getByTestId(testId)).getByRole('button'), { key: 'Enter' });
};

const toggleFilterOption = (testId: string, label: string) => {
  openFilter(testId);
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: label }));
};

const search = (term: string) => {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: term } });
};

describe('InstrumentShowcase', () => {
  // Without this, a filtered-out card stays mounted for its 1.5 second exit animation.
  beforeAll(() => {
    MotionGlobalConfig.skipAnimations = true;
  });

  afterAll(() => {
    MotionGlobalConfig.skipAnimations = false;
  });

  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('should cancel Enter on a button inside a card, so it does not also click the button and open that card', () => {
    renderShowcase();
    const licenseButton = within(screen.getByTestId('instrument-card-beta')).getByRole('button');
    // `fireEvent` returns false once a handler has called `preventDefault`.
    expect(fireEvent.keyDown(licenseButton, { key: 'Enter' })).toBe(false);
  });

  it('should say so when no instrument matches, rather than leave the list blank', () => {
    renderShowcase();
    search('zzzz');
    expect(screen.getByTestId('instrument-showcase-empty').textContent).toContain('No instruments match your search.');
  });

  it('should clear the search and the filters from the empty state, bringing the whole list back', async () => {
    renderShowcase();
    search('zzzz');
    fireEvent.click(screen.getByTestId('instrument-showcase-clear-filters'));
    await expectCardIds([alpha.id, beta.id, gamma.id]);
  });

  it.each([
    {
      data: [beta, alpha],
      expected: ['alpha', 'beta'],
      filter: 'a kind',
      narrow: () => toggleFilterOption('instrument-kind-filter', 'Series')
    },
    {
      data: [alpha],
      expected: ['alpha'],
      filter: 'a language',
      narrow: () => toggleFilterOption('instrument-language-filter', 'French')
    },
    {
      data: instruments,
      expected: ['alpha', 'beta', 'gamma'],
      filter: 'a tag',
      // An open menu hides the rest of the page, so the second term is the search, entered first.
      narrow: () => {
        search('Alpha');
        toggleFilterOption('instrument-tag-filter', 'Mood');
      }
    }
  ])(
    'should offer to clear $filter that matches nothing, bringing the whole list back',
    async ({ data, expected, narrow }) => {
      renderShowcase(data);
      narrow();
      fireEvent.click(await screen.findByTestId('instrument-showcase-clear-filters'));
      await expectCardIds(expected);
    }
  );

  it('should keep Enter on the clear button for the button, rather than opening an instrument', () => {
    renderShowcase();
    search('zzzz');
    expect(fireEvent.keyDown(screen.getByTestId('instrument-showcase-clear-filters'), { key: 'Enter' })).toBe(true);
  });

  it('should say no instruments are available when there are none, offering no filters to clear', () => {
    render(<InstrumentShowcase data={[]} onSelect={vi.fn()} />);
    expect(screen.getByTestId('instrument-showcase-empty').textContent).toBe('No instruments are available.');
    expect(screen.queryByTestId('instrument-showcase-clear-filters')).toBeNull();
  });

  // happy-dom computes no layout, so the responsive stacking is asserted through its utility classes;
  // testing/src/specs/accessible-instruments.spec.ts measures the rendered result at phone width.
  it('should stack the search bar above the filters below the lg breakpoint, so a phone gives it the full width', () => {
    render(<InstrumentShowcase data={[]} onSelect={vi.fn()} />);
    const searchBar = screen.getByTestId('instrument-search-bar');
    expect([...searchBar.classList]).toContain('w-full');
    expect([...searchBar.parentElement!.classList]).toEqual(expect.arrayContaining(['flex-col', 'lg:flex-row']));
  });

  it('should not select anything when Enter is pressed with no matching instruments', () => {
    const onSelect = vi.fn();
    render(<InstrumentShowcase data={[]} onSelect={onSelect} />);
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('should list the instruments alphabetically by title', () => {
    renderShowcase();
    expect(cardIds()).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('should select an instrument when its card is clicked', () => {
    const onSelect = renderShowcase();
    fireEvent.click(screen.getByTestId('instrument-card-gamma'));
    expect(onSelect).toHaveBeenCalledWith(gamma, undefined);
  });

  it('should keep only the instruments whose title matches the search, ignoring case', async () => {
    renderShowcase();
    search('questionNAIRE');
    await expectCardIds(['beta']);
  });

  it('should keep the instruments whose tags match the search, so a domain finds its instruments', async () => {
    renderShowcase();
    search('mood');
    await expectCardIds(['beta', 'gamma']);
  });

  it('should keep only the instruments of a selected kind', async () => {
    renderShowcase();
    toggleFilterOption('instrument-kind-filter', 'Interactive');
    await expectCardIds(['alpha']);
  });

  it('should keep only the instruments available in a selected language', async () => {
    renderShowcase();
    toggleFilterOption('instrument-language-filter', 'French');
    await expectCardIds(['beta', 'gamma']);
  });

  it('should keep only the instruments carrying a selected tag', async () => {
    renderShowcase();
    toggleFilterOption('instrument-tag-filter', 'Memory');
    await expectCardIds(['alpha']);
  });

  describe('when the language changes the tags', () => {
    const french = instruments.map((instrument) => ({
      ...instrument,
      tags: instrument.tags.map((tag) => (tag === 'Mood' ? 'Humeur' : tag))
    }));

    it('should stop filtering by a tag the menu no longer offers, rather than match nothing', async () => {
      const { rerender } = render(<InstrumentShowcase data={instruments} onSelect={vi.fn()} />);
      toggleFilterOption('instrument-tag-filter', 'Mood');
      await expectCardIds(['beta', 'gamma']);
      rerender(<InstrumentShowcase data={french} onSelect={vi.fn()} />);
      await expectCardIds(['alpha', 'beta', 'gamma']);
    });

    it('should keep filtering by a tag that reads the same in both languages', async () => {
      const { rerender } = render(<InstrumentShowcase data={instruments} onSelect={vi.fn()} />);
      toggleFilterOption('instrument-tag-filter', 'Memory');
      await expectCardIds(['alpha']);
      rerender(<InstrumentShowcase data={french} onSelect={vi.fn()} />);
      await expectCardIds(['alpha']);
      expect(screen.getByRole('menuitemcheckbox', { name: 'Memory' }).getAttribute('aria-checked')).toBe('true');
    });

    it('should not count a tag the menu no longer offers as a filter, since clearing it would change nothing', async () => {
      const { rerender } = render(<InstrumentShowcase data={instruments} onSelect={vi.fn()} />);
      toggleFilterOption('instrument-tag-filter', 'Mood');
      rerender(<InstrumentShowcase data={[]} onSelect={vi.fn()} />);
      const emptyState = await screen.findByTestId('instrument-showcase-empty');
      expect(emptyState.textContent).toBe('No instruments are available.');
    });
  });

  it('should offer each tag once, sorted, as a tag filter option', () => {
    renderShowcase();
    openFilter('instrument-tag-filter');
    expect(screen.getAllByRole('menuitemcheckbox').map((option) => option.textContent)).toEqual([
      'Anxiety',
      'Memory',
      'Mood'
    ]);
  });

  it('should offer every available tag after the data is passed again, so an active search cannot shrink the tag filter', async () => {
    const onSelect = vi.fn();
    const { rerender } = render(<InstrumentShowcase data={instruments} onSelect={onSelect} />);

    search('Alpha');
    await expectCardIds(['alpha']);
    // The parent re-renders with a new array instance, as Remote Assignment does on dialog open.
    rerender(<InstrumentShowcase data={[...instruments]} onSelect={onSelect} />);
    search('');
    await expectCardIds(['alpha', 'beta', 'gamma']);

    openFilter('instrument-tag-filter');
    expect(screen.getAllByRole('menuitemcheckbox').map((option) => option.textContent)).toEqual([
      'Anxiety',
      'Memory',
      'Mood'
    ]);
  });

  it('should highlight the first instrument, so Enter has something to open', () => {
    renderShowcase();
    expect(isHighlighted(alpha)).toBe(true);
  });

  it('should move the highlight down when ArrowDown is pressed', () => {
    renderShowcase();
    pressKey('ArrowDown');
    expect(isHighlighted(beta)).toBe(true);
  });

  it('should keep the highlight on the last instrument when ArrowDown is pressed there', () => {
    renderShowcase();
    pressKey('ArrowDown');
    pressKey('ArrowDown');
    pressKey('ArrowDown');
    expect(isHighlighted(gamma)).toBe(true);
  });

  it('should move the highlight up when ArrowUp is pressed', () => {
    renderShowcase();
    pressKey('ArrowDown');
    pressKey('ArrowUp');
    expect(isHighlighted(alpha)).toBe(true);
  });

  it('should keep the highlight on the first instrument when ArrowUp is pressed there', () => {
    renderShowcase();
    pressKey('ArrowUp');
    expect(isHighlighted(alpha)).toBe(true);
  });

  it('should not cancel the arrow keys when nothing matches, so the caret still moves in the search bar', () => {
    renderShowcase([]);
    expect(pressKey('ArrowDown')).toBe(true);
  });

  it('should leave the highlight in place when another key is pressed', () => {
    renderShowcase();
    pressKey('ArrowDown');
    pressKey('a');
    expect(isHighlighted(beta)).toBe(true);
  });

  it('should select the highlighted instrument when Enter is pressed', () => {
    const onSelect = renderShowcase();
    pressKey('ArrowDown');
    pressKey('Enter');
    expect(onSelect).toHaveBeenCalledWith(beta, undefined);
  });

  it('should move the highlight back to the first match when the search changes', async () => {
    renderShowcase();
    pressKey('ArrowDown');
    pressKey('ArrowDown');
    search('a');
    await waitFor(() => expect(isHighlighted(alpha)).toBe(true));
  });

  it('should scroll the highlighted instrument into view, so keyboard navigation never leaves it offscreen', () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    renderShowcase();
    pressKey('ArrowDown');
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByTestId('instrument-card-beta').closest('li'));
  });

  it('should offer no language on a card when no allowed languages are given', () => {
    const onSelect = renderShowcase();
    expect(screen.queryByTestId('instrument-language-beta')).toBeNull();
    fireEvent.click(screen.getByTestId('instrument-card-beta'));
    expect(onSelect).toHaveBeenCalledWith(beta, undefined);
  });

  it('should offer the languages a card may be opened in, defaulting to the interface language', () => {
    renderWithLanguages(['en', 'fr']);
    expect(screen.getByTestId('instrument-language-beta').textContent).toBe('English');
  });

  it('should leave the dropdown off a card with only one language to offer', () => {
    renderWithLanguages(['en']);
    expect(screen.queryByTestId('instrument-language-beta')).toBeNull();
  });

  it('should open the card in the language it was left on, rather than asking again', () => {
    const onSelect = renderWithLanguages(['en', 'fr']);
    fireEvent.click(screen.getByTestId('instrument-language-beta'));
    fireEvent.click(screen.getByRole('option', { name: 'French' }));
    fireEvent.click(screen.getByTestId('instrument-card-beta'));
    expect(onSelect).toHaveBeenCalledWith(beta, 'fr');
  });

  it('should not open the instrument when the language dropdown itself is clicked', () => {
    const onSelect = renderWithLanguages(['en', 'fr']);
    fireEvent.click(screen.getByTestId('instrument-language-beta'));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('should not open the highlighted instrument when Enter is pressed on a language dropdown', () => {
    const onSelect = renderWithLanguages(['en', 'fr']);
    fireEvent.keyDown(screen.getByTestId('instrument-language-beta'), { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('should keep each card on its own language, so one choice does not change another', () => {
    const delta = createInstrument({
      id: 'delta',
      kind: 'FORM',
      supportedLanguages: ['en', 'fr'],
      tags: ['Mood'],
      title: 'Delta Questionnaire'
    });
    const onSelect = renderWithLanguages(['en', 'fr'], [beta, delta]);
    fireEvent.click(screen.getByTestId('instrument-language-beta'));
    fireEvent.click(screen.getByRole('option', { name: 'French' }));
    fireEvent.click(screen.getByTestId('instrument-card-delta'));
    expect(onSelect).toHaveBeenCalledWith(delta, 'en');
  });

  describe('a card filtered out of the list', () => {
    const itemOf = (id: string) => screen.getByTestId(`instrument-card-${id}`).closest('li')!;

    /** Every card has appeared, and what happens to one from here on is animated. */
    const renderSettledShowcase = async () => {
      renderShowcase();
      await waitFor(() => {
        expect(['alpha', 'beta', 'gamma'].map((id) => itemOf(id).style.opacity)).toEqual(['1', '1', '1']);
      });
      MotionGlobalConfig.skipAnimations = false;
    };

    const transformWhileLeaving = async () => {
      await renderSettledShowcase();
      const item = itemOf('alpha');
      search('Gamma');
      await waitFor(() => expect(Number(item.style.opacity)).toBeLessThan(1));
      expect(item.isConnected).toBe(true);
      return item.style.transform;
    };

    afterEach(() => {
      MotionGlobalConfig.skipAnimations = true;
      mocks.prefersReducedMotion = false;
    });

    it('should let clicks through from the moment it starts to leave, since it lies over the cards that remain', async () => {
      const letsClicksThrough = (id: string) => itemOf(id).classList.contains('pointer-events-none');
      await renderSettledShowcase();
      expect(letsClicksThrough('alpha')).toBe(false);
      search('Gamma');
      expect(letsClicksThrough('alpha')).toBe(true);
      expect(letsClicksThrough('gamma')).toBe(false);
    });

    it('should sink as it fades', async () => {
      expect(await transformWhileLeaving()).toContain('translateY');
    });

    it('should fade in place under reduced motion, which would otherwise move it aside before it had faded', async () => {
      mocks.prefersReducedMotion = true;
      expect(await transformWhileLeaving()).toBe('none');
    });

    it('should not wait its turn under reduced motion, since the card in its place is already there beneath it', async () => {
      mocks.prefersReducedMotion = true;
      await renderSettledShowcase();
      search('Alpha');
      // The last card would otherwise wait 0.3 seconds and then fade for 1.5.
      await waitFor(() => expect(cardIds()).toEqual(['alpha']), { timeout: 1000 });
    });
  });
});
