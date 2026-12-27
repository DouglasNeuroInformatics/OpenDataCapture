// @vitest-environment happy-dom

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAppStore } from '@/store';
import { loadDefaultInstruments } from '@/store/slices/instrument.slice';

import { Editor } from '../Editor';

vi.mock('../EditorPane', () => ({ EditorPane: () => null }));

vi.mock('../setup', () => ({}));

vi.mock('idb-keyval', () => ({ del: vi.fn(), get: vi.fn(), set: vi.fn() }));

vi.mock('@/instruments', () => {
  const defaultSelectedInstrument = {
    category: 'Templates',
    files: [{ content: 'export default {};', name: 'index.ts' }],
    id: 'default',
    kind: 'FORM',
    label: 'Unilingual Form'
  };
  return { defaultInstruments: [defaultSelectedInstrument], defaultSelectedInstrument };
});

const { addFile } = useAppStore.getState();

const closeTab = (filename: string) => fireEvent.click(screen.getByRole('button', { name: `Close ${filename}` }));

/** The buttons of the sidebar's files take their names from an input, so only a tab's own button has text. */
const getTab = (filename: string) => screen.getByText(filename);

describe('Editor', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
  });

  beforeEach(() => {
    useAppStore.setState(loadDefaultInstruments);
    addFile({ content: '', name: 'a.ts' });
    addFile({ content: '', name: 'b.ts' });
    render(<Editor />);
  });

  afterEach(cleanup);

  it('should name the buttons of its toolbar, which show only an icon', () => {
    for (const name of ['View Files', 'Add File', 'Upload Files']) {
      expect(screen.getByRole('button', { name })).toBeDefined();
    }
  });

  it('should move the focus to the next tab when a background one is closed, or to the previous one when it is the last', () => {
    closeTab('index.ts');
    expect(document.activeElement).toBe(getTab('a.ts'));
    fireEvent.click(getTab('a.ts'));
    closeTab('b.ts');
    expect(document.activeElement).toBe(getTab('a.ts'));
  });

  it('should move the focus to the tab of the file that is shown next when the active one is closed', () => {
    fireEvent.click(getTab('a.ts'));
    closeTab('a.ts');
    expect(document.activeElement).toBe(getTab('index.ts'));
    expect(getTab('index.ts').getAttribute('aria-current')).toBe('true');
  });

  it('should move the focus to View Files when the last tab is closed, so a keyboard user can open a file again', () => {
    for (const filename of ['a.ts', 'b.ts', 'index.ts']) {
      closeTab(filename);
    }
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'View Files' }));
  });
});
