import type { FC } from 'react';

import type { Language } from '@opendatacapture/schemas/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/_app/instruments/accessible-instruments';
import { GroupAccessDeniedError } from '@/utils/group-access';

import '@/services/i18n';

type InstrumentInfoStub = {
  details: { title: string };
  id: string;
  /** A file instrument needs neither, so the stubs that stand in for one carry neither. */
  internal?: { edition: number; name: string };
  kind: 'FILE' | 'FORM';
  supportedLanguages?: string[];
};

type MockState = {
  activeLanguages: string[];
  /** The group as the API has it, which is what the page must filter by. */
  group: undefined | { accessibleInstrumentIds: string[] };
  instrumentInfo: InstrumentInfoStub[] | undefined;
  /** The token's copy of the group, which a test may give a stale instrument list the page must ignore. */
  store: {
    currentGroup: null | { accessibleInstrumentIds?: string[]; id: string };
    currentUser: null | { ability: { rulesFor: (action: string, subject: string) => { conditions?: object }[] } };
  };
};

const mocks = vi.hoisted(() => {
  const state: MockState = {
    activeLanguages: ['en', 'fr', 'es'],
    group: undefined,
    instrumentInfo: undefined,
    store: { currentGroup: null, currentUser: null }
  };
  return { ...state, navigate: vi.fn(), showcaseProps: vi.fn() };
});

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  createFileRoute: () => (options: { component: FC }) => ({ options }),
  useNavigate: () => mocks.navigate
}));
// The real showcase owns the per-card language dropdown; this stub reports the languages it was
// given and hands one back, which is all this route is responsible for.
vi.mock('@/components/InstrumentShowcase', () => ({
  InstrumentShowcase: (props: {
    allowedLanguages?: readonly Language[];
    data: InstrumentInfoStub[];
    onSelect: (info: InstrumentInfoStub, language?: Language) => void;
  }) => {
    mocks.showcaseProps(props);
    return (
      <div data-testid="instrument-search-bar">
        <input />
        {props.data.map((instrument) => (
          <button key={instrument.id} type="button" onClick={() => props.onSelect(instrument, 'fr')}>
            {instrument.details.title}
          </button>
        ))}
      </div>
    );
  }
}));
vi.mock('@/hooks/useGroupQuery', () => ({ useGroupQuery: () => ({ data: mocks.group }) }));
vi.mock('@/hooks/useInstrumentInfoQuery', () => ({
  useInstrumentInfoQuery: () => ({ data: mocks.instrumentInfo })
}));
vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({ data: { activeLanguages: mocks.activeLanguages } })
}));
vi.mock('@/hooks/useShownWalkthrough', () => ({ useShownWalkthrough: () => null }));
vi.mock('@/store', () => ({
  useAppStore: Object.assign((selector: (store: typeof mocks.store) => unknown) => selector(mocks.store), {
    getState: () => mocks.store
  })
}));

const AccessibleInstrumentsPage = Route.options.component!;

const allowed: InstrumentInfoStub = {
  details: { title: 'Allowed' },
  id: 'instrument-1',
  internal: { edition: 1, name: 'Allowed' },
  kind: 'FORM',
  supportedLanguages: ['en', 'fr']
};
const excluded: InstrumentInfoStub = {
  details: { title: 'Excluded' },
  id: 'instrument-2',
  internal: { edition: 1, name: 'Excluded' },
  kind: 'FORM',
  supportedLanguages: ['en']
};

describe('Route', () => {
  beforeEach(() => {
    mocks.activeLanguages = ['en', 'fr', 'es'];
    mocks.instrumentInfo = [allowed, excluded];
    mocks.group = { accessibleInstrumentIds: ['instrument-1'] };
    mocks.store.currentGroup = { id: 'group-1' };
    mocks.store.currentUser = { ability: { rulesFor: () => [{}] } };
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('should show the page title', () => {
    render(<AccessibleInstrumentsPage />);
    expect(screen.getByRole('heading', { name: 'Administer Instrument' })).toBeTruthy();
  });

  it('should list only the instruments the current group may administer', () => {
    render(<AccessibleInstrumentsPage />);
    expect(screen.getByRole('button', { name: 'Allowed' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Excluded' })).toBeNull();
  });

  // The store's copy is the access token's, which a member keeps from before a manager enabled an
  // instrument until they next sign in or renew it.
  it("should list the group's instruments as the API has them, not as a copy in the store has them", () => {
    mocks.store.currentGroup = { accessibleInstrumentIds: ['instrument-2'], id: 'group-1' };
    render(<AccessibleInstrumentsPage />);
    expect(screen.getByRole('button', { name: 'Allowed' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Excluded' })).toBeNull();
  });

  it('should show a loading fallback while the current group loads, rather than every instrument', () => {
    mocks.group = undefined;
    render(<AccessibleInstrumentsPage />);
    expect(screen.queryByTestId('instrument-search-bar')).toBeNull();
  });

  it('should offer every instrument when no group is selected', () => {
    mocks.store.currentGroup = null;
    render(<AccessibleInstrumentsPage />);
    expect(screen.getByRole('button', { name: 'Excluded' })).toBeTruthy();
  });

  // Only the gateway cannot deliver a file instrument's uploads, so the in-person list must not
  // inherit the remote assignment page's exclusion.
  it('should offer a file instrument the group may administer, since an in-person session can take its uploads', () => {
    mocks.instrumentInfo = [{ details: { title: 'File Upload' }, id: 'instrument-3', kind: 'FILE' }];
    mocks.group = { accessibleInstrumentIds: ['instrument-3'] };
    render(<AccessibleInstrumentsPage />);
    expect(screen.getByRole('button', { name: 'File Upload' })).toBeTruthy();
  });

  it('should show a loading fallback instead of the showcase while the instruments load', () => {
    mocks.instrumentInfo = undefined;
    render(<AccessibleInstrumentsPage />);
    expect(screen.queryByTestId('instrument-search-bar')).toBeNull();
  });

  it('should focus the search bar on arrival, so the clinician can type a name straight away', () => {
    render(<AccessibleInstrumentsPage />);
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });

  it('should offer the showcase only the languages the instance has active', () => {
    mocks.activeLanguages = ['en', 'fr'];
    render(<AccessibleInstrumentsPage />);
    expect(mocks.showcaseProps).toHaveBeenCalledWith(expect.objectContaining({ allowedLanguages: ['en', 'fr'] }));
  });

  it('should open the instrument in the language its card was left on, with no further step', () => {
    render(<AccessibleInstrumentsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Allowed' }));
    expect(mocks.navigate).toHaveBeenCalledWith({
      params: { id: 'instrument-1' },
      search: { language: 'fr' },
      state: { info: allowed },
      to: '/instruments/render/$id'
    });
  });

  it('should let a user who can read the current group open the page', () => {
    expect(() => (Route.options.beforeLoad as () => void)()).not.toThrow();
  });

  it('should deny a user who cannot read the current group the page, since the page reads the group', () => {
    mocks.store.currentUser = { ability: { rulesFor: () => [] } };
    expect(() => (Route.options.beforeLoad as () => void)()).toThrow(GroupAccessDeniedError);
  });

  it('should deny a user who may create records only in another group the page, before they complete an instrument the API refuses', () => {
    const rulesFor = (_action: string, subject: string) => {
      return subject === 'InstrumentRecord' ? [{ conditions: { groupId: { in: ['group-2'] } } }] : [{}];
    };
    mocks.store.currentUser = { ability: { rulesFor } };
    expect(() => (Route.options.beforeLoad as () => void)()).toThrow(GroupAccessDeniedError);
  });
});
