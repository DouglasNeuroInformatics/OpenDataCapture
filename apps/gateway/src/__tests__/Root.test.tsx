// @vitest-environment happy-dom

import { useState } from 'react';

import { useNotificationsStore } from '@douglasneuroinformatics/libui/hooks';
import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { InstrumentRendererProps, InstrumentSubmitHandler } from '@opendatacapture/react-core';
import type { AssignmentRefusal } from '@opendatacapture/schemas/gateway';
import type { InstrumentBundleContainer } from '@opendatacapture/schemas/instrument';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios, { AxiosError } from 'axios';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Root } from '../Root';

const renderer = vi.hoisted((): { props?: InstrumentRendererProps } => ({}));

vi.mock('@cap.js/widget', () => ({}));

vi.mock('@opendatacapture/react-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opendatacapture/react-core')>()),
  InstrumentRenderer: (props: InstrumentRendererProps) => {
    renderer.props = props;
    // The real renderer, too, reads the initial index only once.
    const [seriesIndex] = useState(props.initialSeriesIndex);
    return (
      <div
        data-disable-begin={String(props.disableBegin)}
        data-series-index={seriesIndex}
        data-testid="instrument-renderer"
      >
        {props.beforeBegin}
      </div>
    );
  }
}));

const formTarget: InstrumentBundleContainer = { bundle: 'export default {}', id: 'instrument-1', kind: 'FORM' };

const seriesTarget: InstrumentBundleContainer = {
  bundle: 'export default {}',
  id: 'series-1',
  items: [formTarget, formTarget],
  kind: 'SERIES'
};

const formResult: InstrumentSubmitHandler.AnyContext = {
  data: { score: 1 },
  instrumentId: 'instrument-1',
  kind: 'FORM'
};

function seriesResult(complete: boolean, skipProgress = false): InstrumentSubmitHandler.AnyContext {
  return {
    complete,
    data: { score: 1 },
    instrumentId: 'instrument-1',
    itemIndex: 0,
    kind: 'SERIES',
    seriesInstrumentId: 'series-1',
    skipProgress
  };
}

function renderAssignment(target: InstrumentBundleContainer = formTarget, redirectUrl?: string) {
  return render(
    <Root
      activeLanguages={['en', 'fr']}
      id="assignment-1"
      kind="assignment"
      language="en"
      redirectUrl={redirectUrl}
      target={target}
    />
  );
}

const REDIRECT_URL = 'https://example.com/done';

async function solveChallenge() {
  await act(async () => {
    document.querySelector('cap-widget')!.dispatchEvent(new CustomEvent('solve', { detail: { token: 'cap-token' } }));
    await Promise.resolve();
  });
}

async function submit(result: InstrumentSubmitHandler.AnyContext) {
  await act(async () => {
    await renderer.props!.onSubmit(result);
  });
}

const { adapter: defaultAdapter } = axios.defaults;

function notifications() {
  return useNotificationsStore.getState().notifications;
}

describe('Root', () => {
  let post: MockInstance<typeof axios.post>;
  let patch: MockInstance<typeof axios.patch>;

  beforeEach(() => {
    useNotificationsStore.setState({ notifications: [] });
    post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { token: 'assignment-token' } });
    patch = vi.spyOn(axios, 'patch').mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
    axios.defaults.adapter = defaultAdapter;
    vi.restoreAllMocks();
    i18n.changeLanguage('en');
  });

  it('should reveal the page once mounted on the client, so unstyled server markup is never shown', () => {
    const { container } = render(<Root activeLanguages={['en']} kind="landing" language="en" />);
    expect(container.querySelector<HTMLElement>('.h-screen')?.style.display).toBe('flex');
  });

  it('should render the landing page for a visitor without an assignment', () => {
    render(<Root activeLanguages={['en']} kind="landing" language="en" />);
    expect(screen.getByTestId('gateway-landing')).toBeTruthy();
  });

  it('should translate the landing page when the patient picks another language, so one who cannot read the default can follow it', async () => {
    render(<Root activeLanguages={['en', 'fr']} kind="landing" language="en" />);
    expect(screen.getByRole('heading').textContent).toBe('Welcome');
    fireEvent.keyDown(screen.getByTestId('language-toggle').querySelector('button')!, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Français' }));
    expect(screen.getByRole('heading').textContent).toBe('Bienvenue');
  });

  // The help text both settings pages show states this as a guarantee: a remote assignment
  // celebrates nothing, whatever the instance or the group chose, since nothing here reads either.
  it('should draw no celebration for a remote subject, whichever one the instance was configured with', () => {
    renderAssignment(seriesTarget);
    expect(renderer.props!.completionAnimation).toBe('none');
  });

  it('should keep the instrument locked until the subject solves the verification challenge', () => {
    renderAssignment();
    expect(screen.getByTestId('instrument-renderer').getAttribute('data-disable-begin')).toBe('true');
  });

  it('should exchange a solved challenge for the token that authorizes submissions to the assignment', async () => {
    renderAssignment();
    await solveChallenge();
    expect(post.mock.lastCall?.slice(0, 2)).toEqual(['/api/auth/verify', { id: 'assignment-1', token: 'cap-token' }]);
  });

  it('should unlock the instrument once the server accepts the verification', async () => {
    renderAssignment();
    await solveChallenge();
    expect(screen.getByTestId('instrument-renderer').getAttribute('data-disable-begin')).toBe('false');
  });

  it('should keep the instrument locked and tell the subject to retry when verification fails', async () => {
    post.mockRejectedValue(new Error('Forbidden'));
    renderAssignment();
    await solveChallenge();
    expect(screen.getByTestId('instrument-renderer').getAttribute('data-disable-begin')).toBe('true');
    expect(notifications()).toMatchObject([{ message: 'Verification failed. Try again.', type: 'error' }]);
  });

  it('should replace the solved widget when verification fails, since one that is solved cannot be solved again', async () => {
    post.mockRejectedValueOnce(new Error('Network Error'));
    renderAssignment();
    const solvedWidget = document.querySelector('cap-widget');
    await solveChallenge();
    expect(document.querySelector('cap-widget')).not.toBe(solvedWidget);
    await solveChallenge();
    expect(screen.getByTestId('instrument-renderer').getAttribute('data-disable-begin')).toBe('false');
  });

  it('should refuse to submit before the challenge is solved, since the server would reject it', async () => {
    renderAssignment();
    await expect(submit(formResult)).rejects.toThrow('Cannot submit before verification');
    expect(patch).not.toHaveBeenCalled();
    expect(notifications()).toMatchObject([{ message: 'Complete the verification challenge first.', type: 'error' }]);
  });

  it('should submit a scalar result as a complete assignment, authorized by the token verification gave out', async () => {
    renderAssignment();
    await solveChallenge();
    await submit(formResult);
    expect(patch).toHaveBeenCalledWith(
      '/api/assignments/assignment-1',
      { data: { score: 1 }, kind: 'SCALAR', status: 'COMPLETE' },
      expect.objectContaining({ headers: { Authorization: 'Bearer assignment-token' } })
    );
  });

  it('should let the renderer confirm the save, so the message appears where the patient is reading rather than as a toast', async () => {
    renderAssignment();
    await solveChallenge();
    await submit(formResult);
    expect(renderer.props!.savesSubmissions).toBe(true);
    expect(notifications()).toEqual([]);
  });

  it('should confirm a save that leads straight to the next item, aloud too, since no screen in between does', async () => {
    renderAssignment(seriesTarget);
    expect(screen.getByRole('status').textContent).toBe('');
    await solveChallenge();
    await submit(seriesResult(false, true));
    const message = 'Your answers were saved. Continue with the next questionnaire.';
    expect(notifications()).toMatchObject([{ message, type: 'success' }]);
    expect(screen.getByRole('status').textContent).toContain(message);
  });

  it('should leave the confirmation to the screen between two items where the series shows one', async () => {
    renderAssignment(seriesTarget);
    await solveChallenge();
    await submit(seriesResult(false));
    expect(notifications()).toEqual([]);
  });

  it('should not leave the confirmation of an item on the completion screen, which has its own', async () => {
    renderAssignment(seriesTarget);
    await solveChallenge();
    await submit(seriesResult(false, true));
    await submit(seriesResult(true, true));
    expect(notifications()).toEqual([]);
  });

  it('should keep a notification that the instrument raised as it finished, which only it knows the meaning of', async () => {
    renderAssignment(seriesTarget);
    await solveChallenge();
    await submit(seriesResult(false, true));
    act(() => useNotificationsStore.getState().addNotification({ title: 'New High Score', type: 'success' }));
    await submit(seriesResult(true, true));
    expect(notifications()).toMatchObject([{ title: 'New High Score' }]);
  });

  it('should announce the kind of a notification that has no title, as libui draws it', () => {
    renderAssignment();
    act(() => useNotificationsStore.getState().addNotification({ type: 'warning' }));
    expect(screen.getByRole('status').textContent).toContain('Warning');
  });

  it('should name the position of the series item it submits, so the server stores it against no other', async () => {
    renderAssignment(seriesTarget);
    await solveChallenge();
    await submit(seriesResult(false));
    expect(patch.mock.lastCall?.[1]).toMatchObject({ itemIndex: 0, kind: 'SERIES' });
  });

  it('should mark a series assignment complete once its last item is submitted', async () => {
    renderAssignment(seriesTarget);
    await solveChallenge();
    await submit(seriesResult(true));
    expect(patch).toHaveBeenCalledWith(
      '/api/assignments/assignment-1',
      { ...seriesResult(true), status: 'COMPLETE' },
      expect.anything()
    );
  });

  it('should leave the status of a series assignment unchanged while items remain', async () => {
    renderAssignment(seriesTarget);
    await solveChallenge();
    await submit(seriesResult(false));
    expect(patch).toHaveBeenCalledWith(
      '/api/assignments/assignment-1',
      { ...seriesResult(false), status: undefined },
      expect.anything()
    );
  });

  it('should report an error instead of submitting a scalar result for a series target', async () => {
    renderAssignment(seriesTarget);
    await solveChallenge();
    await expect(submit(formResult)).rejects.toThrow("Cannot submit result of kind 'FORM'");
    expect(patch).not.toHaveBeenCalled();
    expect(notifications()).toMatchObject([
      { message: 'An unexpected error occurred. Contact the person who sent you this link.', type: 'error' }
    ]);
  });

  it('should offer to send the subject on to the redirect URL once the assignment is complete', async () => {
    renderAssignment(formTarget, REDIRECT_URL);
    await solveChallenge();
    await submit(formResult);
    expect(screen.getByTestId('completion-redirect-link').getAttribute('href')).toBe(REDIRECT_URL);
  });

  it('should not send the subject on while items of a series remain', async () => {
    renderAssignment(seriesTarget, REDIRECT_URL);
    await solveChallenge();
    await submit(seriesResult(false));
    expect(screen.queryByTestId('completion-redirect')).toBeNull();
  });

  it('should send the subject on once the last item of a series is submitted', async () => {
    renderAssignment(seriesTarget, REDIRECT_URL);
    await solveChallenge();
    await submit(seriesResult(true));
    expect(screen.getByTestId('completion-redirect')).toBeTruthy();
  });

  it('should leave the subject on the completion screen when the assignment has no redirect URL', async () => {
    renderAssignment(formTarget);
    await solveChallenge();
    await submit(formResult);
    expect(screen.queryByTestId('completion-redirect')).toBeNull();
  });

  it('should not send the subject on when the gateway did not record the submission', async () => {
    patch.mockRejectedValue(new Error('Network Error'));
    renderAssignment(formTarget, REDIRECT_URL);
    await solveChallenge();
    await expect(submit(formResult)).rejects.toThrow('Network Error');
    expect(screen.queryByTestId('completion-redirect')).toBeNull();
  });

  describe('when the gateway refuses a request', () => {
    /** Answers beneath axios, so that its interceptors run on the refusal as they do in the browser. */
    function failRequests(refusal?: AssignmentRefusal) {
      axios.defaults.adapter = (config) => {
        const response = refusal && { config, data: refusal, headers: {}, status: 409, statusText: 'Conflict' };
        return Promise.reject(new AxiosError('Request failed', undefined, config, null, response));
      };
    }

    async function submitInVain(result: InstrumentSubmitHandler.AnyContext, refusal?: AssignmentRefusal) {
      patch.mockRestore();
      failRequests(refusal);
      await act(async () => {
        await expect(renderer.props!.onSubmit(result)).rejects.toThrow('Request failed');
      });
    }

    it('should load the page again when verification finds the link inactive, in the language the patient picked', async () => {
      const replace = vi.spyOn(window.location, 'replace').mockImplementation(() => undefined);
      post.mockRestore();
      failRequests({ code: 'ASSIGNMENT_COMPLETED' });
      renderAssignment();
      act(() => i18n.changeLanguage('fr'));
      await solveChallenge();
      await vi.waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith('?lang=fr'));
      expect(notifications()).toEqual([]);
    });

    it('should resume a series at the item the gateway expects, without another verification', async () => {
      renderAssignment(seriesTarget);
      await solveChallenge();
      await submitInVain(seriesResult(false), { code: 'SERIES_ITEM_MISMATCH', nextItemIndex: 1 });
      expect(screen.getByTestId('instrument-renderer').dataset).toMatchObject({
        disableBegin: 'false',
        seriesIndex: '1'
      });
    });

    it('should tell the patient why their answers were not saved again, in place of the generic notification', async () => {
      renderAssignment(seriesTarget);
      await solveChallenge();
      await submitInVain(seriesResult(false), { code: 'SERIES_ITEM_MISMATCH', nextItemIndex: 1 });
      expect(screen.getByRole('alert').textContent).toContain('any changes you made since were not saved');
      expect(notifications()).toEqual([]);
    });

    it('should not leave the confirmation of an earlier item beside the notice that a series has resumed', async () => {
      renderAssignment(seriesTarget);
      await solveChallenge();
      await submit(seriesResult(false, true));
      await submitInVain(seriesResult(false, true), { code: 'SERIES_ITEM_MISMATCH', nextItemIndex: 1 });
      expect(notifications()).toEqual([]);
    });

    it('should keep a resumed series where it is when a later submission fails, so its answers are not lost', async () => {
      renderAssignment(seriesTarget);
      await solveChallenge();
      await submitInVain(seriesResult(false), { code: 'SERIES_ITEM_MISMATCH', nextItemIndex: 1 });
      await submitInVain(seriesResult(true));
      expect(screen.getByTestId('instrument-renderer').dataset.seriesIndex).toBe('1');
      expect(screen.getByRole('status').textContent).toContain('The request could not be completed.');
    });

    it('should not lead on to the next item when the refused answers end the series, as when consent is declined', async () => {
      renderAssignment(seriesTarget);
      await solveChallenge();
      await submitInVain(seriesResult(true), { code: 'SERIES_ITEM_MISMATCH', nextItemIndex: 1 });
      expect(screen.getByRole('heading').textContent).toBe('Answers Not Changed');
      expect(screen.queryByTestId('instrument-renderer')).toBeNull();
    });

    it('should tell a patient whose assignment is already complete that their answers were received, and send them on', async () => {
      renderAssignment(formTarget, REDIRECT_URL);
      await solveChallenge();
      await submitInVain(formResult, { code: 'ASSIGNMENT_COMPLETED' });
      expect(screen.getByRole('heading').textContent).toBe('Already Completed');
      expect(screen.getByTestId('completion-redirect-link').getAttribute('href')).toBe(REDIRECT_URL);
      expect(notifications()).toEqual([]);
    });

    it('should leave a patient whose assignment is already complete on that page when it has no redirect URL', async () => {
      renderAssignment();
      await solveChallenge();
      await submitInVain(formResult, { code: 'ASSIGNMENT_COMPLETED' });
      expect(screen.getByTestId('submission-refused')).toBeTruthy();
      expect(screen.queryByTestId('completion-redirect')).toBeNull();
    });

    it('should tell a patient whose assignment is gone that what they just sent was not saved, since it may be cancelled', async () => {
      renderAssignment();
      await solveChallenge();
      await submitInVain(formResult, { code: 'ASSIGNMENT_NOT_FOUND' });
      expect(screen.getByRole('alert').textContent).toContain('the answers you just sent were not saved');
      expect(notifications()).toEqual([]);
    });
  });
});
