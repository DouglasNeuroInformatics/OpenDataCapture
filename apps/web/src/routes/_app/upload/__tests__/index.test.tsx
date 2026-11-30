import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Route } from '@/routes/_app/upload/index';

import '@/services/i18n';

const mocks = vi.hoisted(() => ({
  instruments: [] as { details: { title: string }; id: string; kind: string }[],
  loadingRenders: 0,
  navigate: vi.fn(),
  useInstrumentInfoQuery: vi.fn()
}));

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mocks.navigate
}));
vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: { tableColorMode: 'tags' } }) }));
vi.mock('@/hooks/useInstrumentInfoQuery', () => ({
  useInstrumentInfoQuery: (options: unknown) => {
    mocks.useInstrumentInfoQuery(options);
    if (mocks.loadingRenders > 0) {
      mocks.loadingRenders--;
      return { data: undefined };
    }
    return { data: mocks.instruments };
  }
}));

const INSTRUMENTS = [
  { details: { title: 'Happiness Questionnaire' }, id: 'happiness', kind: 'FORM' },
  { details: { title: 'Sleep Diary' }, id: 'sleep', kind: 'FORM' }
];

const renderPage = () => {
  const Component = Route.options.component!;
  return render(<Component />);
};

describe('Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.instruments = INSTRUMENTS;
    mocks.loadingRenders = 0;
  });

  afterEach(cleanup);

  it('should only request form instruments, since only forms can be uploaded from a CSV', () => {
    renderPage();
    expect(mocks.useInstrumentInfoQuery).toHaveBeenCalledWith({ params: { kind: 'FORM' } });
  });

  it('should list the title of every uploadable instrument and name its kind in words, not as the stored value', () => {
    renderPage();
    expect(screen.getByText('Happiness Questionnaire')).toBeTruthy();
    expect(screen.getByText('Sleep Diary')).toBeTruthy();
    expect(screen.getAllByText('Form')).toHaveLength(2);
    expect(screen.queryByText('FORM')).toBeNull();
  });

  it('should list the instruments once the query data arrives, so a page opened while loading fills in', () => {
    mocks.loadingRenders = 1;
    const Component = Route.options.component!;
    const { rerender } = render(<Component />);
    rerender(<Component />);
    expect(screen.getByText('Happiness Questionnaire')).toBeTruthy();
  });

  it('should render a bounded number of times while the query has no data, so loading does not loop', () => {
    mocks.loadingRenders = 50;
    renderPage();
    expect(mocks.useInstrumentInfoQuery.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('should narrow the list to instruments whose title matches the search term', () => {
    renderPage();
    fireEvent.change(screen.getByPlaceholderText('Search by instrument title'), { target: { value: 'sleep' } });
    expect(screen.queryByText('Happiness Questionnaire')).toBeNull();
    expect(screen.getByText('Sleep Diary')).toBeTruthy();
  });

  it('should open the upload page of the instrument that was clicked', () => {
    renderPage();
    fireEvent.click(screen.getByText('Sleep Diary'));
    expect(mocks.navigate).toHaveBeenCalledWith({ params: { instrumentId: 'sleep' }, to: '/upload/$instrumentId' });
  });
});
