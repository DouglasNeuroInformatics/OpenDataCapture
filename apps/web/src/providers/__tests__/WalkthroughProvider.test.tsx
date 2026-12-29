import type { MouseEventHandler, ReactNode, Ref } from 'react';

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WalkthroughProvider } from '@/providers/WalkthroughProvider';
import type { ActiveWalkthrough } from '@/store/types';
import { TARGET_TIMEOUT } from '@/utils/walkthrough';

import '@/services/i18n';

// Test scaffolding rather than copy, so it is not translated -- `jsx-no-literals` still applies here.
const CHILD_TEXT = 'Page Content';

/** The welcome tutorial's own steps, before the card every tutorial closes on. */
const STEP_COUNT_WITHOUT_GATEWAY = 16;

// Not copy: the address of the documentation every tutorial ends by pointing at.
const DOCS_URL = 'https://opendatacapture.org/en/docs';

type Rect = { bottom: number; left: number; right: number; top: number };

const mocks = vi.hoisted(() => {
  const can = vi.fn((_action: string, _subject: string) => true);
  /** The rules the API writes on `read Group`: one with no condition covers every group the token holds. */
  const rulesFor = vi.fn((_action: string, _subject: string): { conditions?: object }[] => [{}]);
  const store: {
    activeWalkthrough: ActiveWalkthrough;
    currentGroup: null | { id: string; settings: { sessionInstrumentId?: string } };
    currentSession: unknown;
    currentUser: null | {
      ability: {
        can: (action: string, subject: string) => boolean;
        rulesFor: (action: string, subject: string) => { conditions?: object }[];
      };
    };
    endSession: () => void;
    isDisclaimerAccepted: boolean;
    isWalkthroughComplete: boolean;
    setActiveWalkthrough: (activeWalkthrough: ActiveWalkthrough) => void;
    setIsWalkthroughComplete: (isWalkthroughComplete: boolean) => void;
    startSession: (session: unknown) => void;
  } = {
    activeWalkthrough: 'WELCOME',
    currentGroup: { id: 'group-1', settings: {} },
    currentSession: null,
    currentUser: { ability: { can, rulesFor } },
    endSession: vi.fn(() => {
      store.currentSession = null;
    }),
    isDisclaimerAccepted: true,
    isWalkthroughComplete: false,
    setActiveWalkthrough: vi.fn(),
    setIsWalkthroughComplete: vi.fn(),
    startSession: vi.fn((session) => {
      store.currentSession = session;
    })
  };
  return {
    can,
    config: {
      dev: { disableTutorial: false },
      setup: { isGatewayEnabled: false }
    },
    isDesktop: true,
    isExitHeld: false,
    navigate: vi.fn(),
    rulesFor,
    setupState: { isBulkRemoteAssignmentsEnabled: true, isDemo: false, isMailEnabled: false },
    store
  };
});

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => mocks.navigate
}));
vi.mock('qrcode', () => ({ default: { toCanvas: vi.fn() } }));
vi.mock('@/config', () => ({ config: mocks.config }));
vi.mock('@/hooks/useIsDesktop', () => ({ useIsDesktop: () => mocks.isDesktop }));
vi.mock('@/hooks/useSetupStateQuery', () => ({ useSetupStateQuery: () => ({ data: mocks.setupState }) }));
vi.mock('@/hooks/useIsStartingSession', () => ({ useIsStartingSession: () => false }));
vi.mock('@/store', () => ({
  useAppStore: Object.assign((selector: (store: typeof mocks.store) => unknown) => selector(mocks.store), {
    getState: () => mocks.store
  })
}));
// happy-dom has no layout or animation, so the popover exposes the position it is animated to instead.
vi.mock('motion/react', async (importOriginal) => {
  const { AnimatePresence, useIsPresent, usePresence } = await importOriginal<typeof import('motion/react')>();
  /** Never reports that it has finished leaving, so a card dismissed stays mounted as it does while it fades. */
  const HeldExit = () => {
    usePresence();
    return null;
  };
  type MotionDivProps = {
    animate?: { x?: number; y?: number };
    children: ReactNode;
    className?: string;
    inert?: boolean;
    onClickCapture?: MouseEventHandler;
    ref?: Ref<HTMLDivElement>;
  };
  return {
    AnimatePresence: ({ children }: { children: ReactNode }) => {
      return mocks.isExitHeld ? <AnimatePresence>{children}</AnimatePresence> : children;
    },
    motion: {
      div: ({ animate, children, className, inert, onClickCapture, ref }: MotionDivProps) => (
        <div
          className={className}
          data-x={animate?.x}
          data-y={animate?.y}
          inert={inert}
          ref={ref}
          onClickCapture={onClickCapture}
        >
          {children}
          {mocks.isExitHeld && <HeldExit />}
        </div>
      )
    },
    useIsPresent
  };
});

const renderProvider = () => {
  return render(
    <WalkthroughProvider>
      <p>{CHILD_TEXT}</p>
    </WalkthroughProvider>
  );
};

const addTarget = (html: string, rect: Rect = { bottom: 0, left: 0, right: 0, top: 0 }) => {
  const container = document.createElement('div');
  container.innerHTML = html;
  const target = container.firstElementChild!;
  vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ height: rect.bottom - rect.top, width: rect.right - rect.left, x: rect.left, y: rect.top })
  );
  document.body.append(target);
  return { target };
};

const stubPopoverSize = (width: number, height: number) => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
};

/**
 * A target inside a scrolling container, as an app page's content is: the layout scrolls, not the
 * document, and happy-dom reports neither a scroll range nor a layout of its own.
 */
const addTargetInScroller = (html: string, rect: Rect) => {
  const scroller = document.createElement('div');
  scroller.style.overflowY = 'auto';
  Object.defineProperty(scroller, 'scrollHeight', { value: 2000 });
  Object.defineProperty(scroller, 'clientHeight', { value: 500 });
  document.body.append(scroller);
  const { target } = addTarget(html);
  vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ height: rect.bottom - rect.top, width: rect.right - rect.left, x: rect.left, y: rect.top })
  );
  scroller.append(target);
  return { scroller, target };
};

const clickNext = (times = 1) => {
  for (let i = 0; i < times; i++) {
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  }
};

const popoverPosition = (title: string) => {
  const popover = screen.getByText(title).closest('[data-x]')!;
  return { x: Number(popover.getAttribute('data-x')), y: Number(popover.getAttribute('data-y')) };
};

const closeButton = () => screen.getByRole('button', { name: 'Close Tutorial' });

/**
 * Lets a step's effect run to the end: it puts the app into the state the step needs before it
 * navigates, so the navigation is a microtask behind the render.
 */
const flushStep = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

/** The picker's option buttons, told apart from the dialog's own close button by their test id. */
const walkthroughOptions = () => document.querySelectorAll('[data-testid^="walkthrough-option-"]');

/**
 * The showcase's list item and the card inside it, which is where the click that opens the create
 * dialog sits. Built as two elements so a walkthrough clicking the item would not pass.
 */
const addInstrumentCard = () => {
  addTarget('<li data-instrument-index="0"><div data-testid="instrument-card-1"></div></li>');
  return { target: document.querySelector('[data-testid="instrument-card-1"]')! };
};

/** A control of the page's own, focused as the real screens behind a tutorial focus theirs. */
const addFocusedPageControl = () => {
  const control = document.createElement('button');
  control.type = 'submit';
  document.body.append(control);
  control.focus();
  return control;
};

const isSpotlit = (selector: string) => document.querySelector(selector)?.getAttribute('data-spotlight') === 'true';

describe('WalkthroughProvider', () => {
  it('should restore forward focus once a step whose page took it has been positioned', async () => {
    mocks.store.activeWalkthrough = 'REMOTE_ASSIGNMENT';
    renderProvider();
    clickNext(2);
    // The page this step describes focuses its search bar as it mounts, which is after the step has
    // focused the card: the step focuses it again once it has found what it points at.
    const control = addFocusedPageControl();
    addTarget('<div data-testid="instrument-search-bar"></div>');
    await waitFor(() => expect(isSpotlit('[data-testid="instrument-search-bar"]')).toBe(true));
    expect(document.activeElement).not.toBe(control);
    expect(document.activeElement).toBe(screen.getByTestId('walkthrough-next'));
  });

  describe.each(['Enter', ' '])('activation key %j outside the card', (key) => {
    it('should refuse it and hand focus back, so a control the page has focused cannot be activated', () => {
      renderProvider();
      const control = addFocusedPageControl();
      expect(fireEvent.keyDown(control, { key })).toBe(false);
      expect(document.activeElement).toBe(screen.getByTestId('walkthrough-next'));
      // Refocused, since the press that went down outside the card has just handed focus back: a
      // key held down when the tutorial opened comes back up on the page's own control.
      control.focus();
      expect(fireEvent.keyUp(control, { key })).toBe(false);
    });

    it('should leave it alone inside the card, so the keyboard still works the card itself', () => {
      renderProvider();
      const next = screen.getByTestId('walkthrough-next');
      expect(fireEvent.keyDown(next, { key })).toBe(true);
      expect(fireEvent.keyUp(next, { key })).toBe(true);
    });
  });

  it('should leave every other key to the page, so a dialog a step opened can still be dismissed', () => {
    renderProvider();
    const control = addFocusedPageControl();
    expect(fireEvent.keyDown(control, { key: 'Escape' })).toBe(true);
    expect(document.activeElement).toBe(control);
  });

  describe.each([
    ['WELCOME', 16],
    ['REMOTE_ASSIGNMENT', 9],
    ['BULK_REMOTE_ASSIGNMENTS', 10],
    ['MANAGE_GROUP', 13]
  ] as const)('%s keyboard focus', (name, stepCount) => {
    it('should focus the forward action on opening, returning to a step and completing the tutorial', async () => {
      mocks.store.activeWalkthrough = name;
      renderProvider();
      expect(document.activeElement).toBe(screen.getByTestId('walkthrough-next'));
      clickNext(2);
      const back = screen.getByRole('button', { name: 'Back' });
      back.focus();
      fireEvent.click(back);
      expect(document.activeElement).toBe(screen.getByTestId('walkthrough-next'));
      clickNext(stepCount - 1);
      await flushStep();
      expect(document.activeElement).toBe(screen.getByTestId('walkthrough-done'));
    });
  });

  beforeEach(() => {
    mocks.can.mockReturnValue(true);
    mocks.config.dev.disableTutorial = false;
    mocks.config.setup.isGatewayEnabled = false;
    mocks.isDesktop = true;
    mocks.isExitHeld = false;
    mocks.setupState.isBulkRemoteAssignmentsEnabled = true;
    mocks.setupState.isDemo = false;
    mocks.setupState.isMailEnabled = false;
    mocks.store.activeWalkthrough = 'WELCOME';
    mocks.store.currentGroup = { id: 'group-1', settings: {} };
    mocks.store.currentSession = null;
    mocks.rulesFor.mockReturnValue([{}]);
    mocks.store.currentUser = { ability: { can: mocks.can, rulesFor: mocks.rulesFor } };
    mocks.store.isDisclaimerAccepted = true;
    mocks.store.isWalkthroughComplete = false;
    vi.stubEnv('DEV', false);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('should render its children', () => {
    renderProvider();
    expect(screen.getByText(CHILD_TEXT)).toBeTruthy();
  });

  it('should open the welcome walkthrough once the disclaimer is accepted, ignoring the disable flag outside development', () => {
    mocks.config.dev.disableTutorial = true;
    mocks.store.activeWalkthrough = null;
    renderProvider();
    expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith('WELCOME');
  });

  it('should open the welcome walkthrough in development when the tutorial is not disabled', () => {
    vi.stubEnv('DEV', true);
    mocks.store.activeWalkthrough = null;
    renderProvider();
    expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith('WELCOME');
  });

  it('should not open the walkthrough in development when the tutorial is disabled', () => {
    vi.stubEnv('DEV', true);
    mocks.config.dev.disableTutorial = true;
    mocks.store.activeWalkthrough = null;
    renderProvider();
    expect(mocks.store.setActiveWalkthrough).not.toHaveBeenCalled();
  });

  it('should not open the walkthrough before the disclaimer is accepted, so the two never overlap', () => {
    mocks.store.isDisclaimerAccepted = false;
    mocks.store.activeWalkthrough = null;
    renderProvider();
    expect(mocks.store.setActiveWalkthrough).not.toHaveBeenCalled();
  });

  it('should not open the walkthrough once the user has completed it', () => {
    mocks.store.isWalkthroughComplete = true;
    mocks.store.activeWalkthrough = null;
    renderProvider();
    expect(mocks.store.setActiveWalkthrough).not.toHaveBeenCalled();
  });

  it('should not show the walkthrough while it is closed', () => {
    mocks.store.activeWalkthrough = null;
    renderProvider();
    expect(screen.queryByText('Welcome to Open Data Capture 👋')).toBeNull();
  });

  it('should not show the walkthrough on a small screen, whose layout it does not fit', () => {
    mocks.isDesktop = false;
    renderProvider();
    expect(screen.getByText(CHILD_TEXT)).toBeTruthy();
    expect(screen.queryByText('Welcome to Open Data Capture 👋')).toBeNull();
  });

  it('should keep the page mounted as the window crosses the width of a small screen, so nothing entered on it is lost', () => {
    mocks.store.activeWalkthrough = null;
    // In a fragment, as the app passes it.
    const renderApp = () => (
      <WalkthroughProvider>
        <>
          <p>{CHILD_TEXT}</p>
        </>
      </WalkthroughProvider>
    );
    const { rerender } = render(renderApp());
    const page = screen.getByText(CHILD_TEXT);
    for (const isDesktop of [false, true]) {
      mocks.isDesktop = isDesktop;
      rerender(renderApp());
      expect(screen.getByText(CHILD_TEXT)).toBe(page);
    }
  });

  describe('WalkthroughPicker', () => {
    beforeEach(() => {
      mocks.store.activeWalkthrough = 'PICKER';
      mocks.config.setup.isGatewayEnabled = true;
    });

    it('should not be shown while no tutorial is being chosen', () => {
      mocks.store.activeWalkthrough = 'WELCOME';
      renderProvider();
      expect(screen.queryByTestId('walkthrough-picker')).toBeNull();
    });

    it('should offer every tutorial to a group manager who may create assignments in a group', () => {
      renderProvider();
      expect([...walkthroughOptions()].map((option) => option.getAttribute('data-testid'))).toEqual([
        'walkthrough-option-WELCOME',
        'walkthrough-option-REMOTE_ASSIGNMENT',
        'walkthrough-option-BULK_REMOTE_ASSIGNMENTS',
        'walkthrough-option-MANAGE_GROUP'
      ]);
    });

    it('should offer the email template tutorial where the instance can email an assignment link', () => {
      mocks.setupState.isMailEnabled = true;
      mocks.config.setup.isGatewayEnabled = true;
      renderProvider();
      expect(screen.getByTestId('walkthrough-option-EMAIL_TEMPLATES')).toBeTruthy();
    });

    it('should withhold the email template tutorial where the instance cannot send email', () => {
      mocks.config.setup.isGatewayEnabled = true;
      renderProvider();
      expect(screen.queryByTestId('walkthrough-option-EMAIL_TEMPLATES')).toBeNull();
    });

    it('should withhold the group management tutorial from a user working in no group', () => {
      mocks.store.currentGroup = null;
      renderProvider();
      expect(screen.queryByTestId('walkthrough-option-MANAGE_GROUP')).toBeNull();
    });

    it('should offer only the welcome tutorial where assignments are not served, whose pages would redirect', () => {
      mocks.config.setup.isGatewayEnabled = false;
      renderProvider();
      expect(screen.queryByTestId('walkthrough-option-REMOTE_ASSIGNMENT')).toBeNull();
    });

    it('should withhold the bulk tutorial from a user working in no group', () => {
      mocks.store.currentGroup = null;
      renderProvider();
      expect(screen.queryByTestId('walkthrough-option-BULK_REMOTE_ASSIGNMENTS')).toBeNull();
    });

    it('should withhold the bulk tutorial where the instance has that feature switched off', () => {
      mocks.setupState.isBulkRemoteAssignmentsEnabled = false;
      renderProvider();
      expect(screen.queryByTestId('walkthrough-option-BULK_REMOTE_ASSIGNMENTS')).toBeNull();
    });

    it('should withhold both assignment tutorials from a user who cannot read the group being worked in', () => {
      mocks.rulesFor.mockImplementation((_action, subject) => {
        return subject === 'Group' ? [{ conditions: { id: { in: ['group-2'] } } }] : [{}];
      });
      renderProvider();
      expect(walkthroughOptions()).toHaveLength(1);
    });

    it('should withhold the remote assignment tutorial, which starts a session, from a user who may start them only in another group', () => {
      mocks.rulesFor.mockImplementation((_action, subject) => {
        return subject === 'Session' ? [{ conditions: { groupId: { in: ['group-2'] } } }] : [{}];
      });
      renderProvider();
      expect(screen.queryByTestId('walkthrough-option-REMOTE_ASSIGNMENT')).toBeNull();
    });

    it("should withhold the remote assignment tutorial from a user who may not create the record of the group's session instrument", () => {
      mocks.store.currentGroup = { id: 'group-1', settings: { sessionInstrumentId: 'form-1' } };
      mocks.rulesFor.mockImplementation((_action, subject) => (subject === 'InstrumentRecord' ? [] : [{}]));
      renderProvider();
      expect(screen.queryByTestId('walkthrough-option-REMOTE_ASSIGNMENT')).toBeNull();
    });

    it('should withhold both assignment tutorials from a user with no permission over assignments', () => {
      mocks.can.mockReturnValue(false);
      renderProvider();
      expect(walkthroughOptions()).toHaveLength(1);
    });

    it('should withhold both assignment tutorials while nobody is signed in', () => {
      mocks.store.currentUser = null;
      renderProvider();
      expect(walkthroughOptions()).toHaveLength(1);
    });

    it('should start the tutorial the user picks', () => {
      renderProvider();
      fireEvent.click(screen.getByTestId('walkthrough-option-REMOTE_ASSIGNMENT'));
      expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith('REMOTE_ASSIGNMENT');
    });

    it('should start nothing when dismissed', () => {
      renderProvider();
      fireEvent.keyDown(screen.getByTestId('walkthrough-picker'), { key: 'Escape' });
      expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith(null);
    });
  });

  describe('Welcome walkthrough', () => {
    it('should start on the welcome step', () => {
      renderProvider();
      expect(screen.getByText('Welcome to Open Data Capture 👋')).toBeTruthy();
    });

    it("should navigate to the step's page when the user is elsewhere", async () => {
      renderProvider();
      await waitFor(() => {
        expect(mocks.navigate).toHaveBeenCalledWith({ search: undefined, to: '/dashboard' });
      });
    });

    it("should not navigate when the user is already on the step's page", async () => {
      window.history.replaceState(null, '', '/dashboard');
      renderProvider();
      await flushStep();
      expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it('should spotlight the element the step describes', async () => {
      const { target } = addTarget('<div id="sidebar-branding-container"></div>');
      renderProvider();
      await waitFor(() => expect(target.getAttribute('data-spotlight')).toBe('true'));
    });

    it('should take the keyboard from the element it spotlights, so a form inside it cannot be submitted', async () => {
      const { target } = addTarget('<div id="sidebar-branding-container"></div>');
      renderProvider();
      await waitFor(() => expect(target.hasAttribute('inert')).toBe(true));
      clickNext();
      expect(target.hasAttribute('inert')).toBe(false);
    });

    it('should centre its card when the target never arrives, so the step still says its piece', async () => {
      stubPopoverSize(120, 60);
      renderProvider();
      await waitFor(
        () => {
          expect(popoverPosition('Welcome to Open Data Capture 👋')).toEqual({
            x: (window.innerWidth - 120) / 2,
            y: (window.innerHeight - 60) / 2
          });
        },
        { timeout: TARGET_TIMEOUT * 2 }
      );
    });

    it('should remove the spotlight from the previous element when moving to the next step', async () => {
      const { target } = addTarget('<div id="sidebar-branding-container"></div>');
      renderProvider();
      await waitFor(() => expect(target.getAttribute('data-spotlight')).toBe('true'));
      clickNext();
      expect(target.getAttribute('data-spotlight')).toBe('false');
    });

    it('should log the selector of a target that never arrives', async () => {
      renderProvider();
      await waitFor(
        () => {
          expect(console.error).toHaveBeenCalledWith('Failed to find element with query: #sidebar-branding-container');
        },
        { timeout: TARGET_TIMEOUT * 2 }
      );
    });

    it('should place a bottom-left popover below the left edge of its target', async () => {
      addTarget('<div id="sidebar-branding-container"></div>', { bottom: 80, left: 100, right: 300, top: 50 });
      renderProvider();
      await waitFor(() => expect(popoverPosition('Welcome to Open Data Capture 👋')).toEqual({ x: 100, y: 100 }));
    });

    it('should align a bottom-right popover with the right edge of its target', async () => {
      stubPopoverSize(120, 60);
      addTarget('<div data-spotlight-type="export-data-dropdown"></div>', {
        bottom: 80,
        left: 100,
        right: 300,
        top: 50
      });
      renderProvider();
      clickNext(5);
      await waitFor(() => expect(popoverPosition('Bulk Data Export')).toEqual({ x: 180, y: 100 }));
    });

    it('should center a bottom-center popover under its target', async () => {
      stubPopoverSize(120, 60);
      addTarget('<a data-nav-url="/datahub/subjects/123/table"></a>', { bottom: 80, left: 100, right: 300, top: 50 });
      renderProvider();
      clickNext(13);
      await waitFor(() => expect(popoverPosition('Table')).toEqual({ x: 140, y: 100 }));
    });

    it('should place a top-left popover above its target', async () => {
      stubPopoverSize(120, 60);
      addTarget('<div data-field-group="sessionType"></div>', { bottom: 230, left: 100, right: 300, top: 200 });
      renderProvider();
      clickNext(9);
      await waitFor(() => expect(popoverPosition('Type of Assessment')).toEqual({ x: 100, y: 120 }));
    });

    it('should hold a popover whose target sits past the bottom of the viewport inside it', async () => {
      stubPopoverSize(120, 60);
      addTarget('<div id="sidebar-branding-container"></div>', { bottom: 900, left: 100, right: 300, top: 870 });
      renderProvider();
      await waitFor(() => {
        expect(popoverPosition('Welcome to Open Data Capture 👋')).toEqual({ x: 100, y: window.innerHeight - 76 });
      });
    });

    it('should scroll its target up to where the card has room below it, rather than over it', async () => {
      stubPopoverSize(120, 60);
      // The foot of the page: the card below it would otherwise be held in the viewport on top of it.
      const { scroller } = addTargetInScroller('<div id="sidebar-branding-container"></div>', {
        bottom: 760,
        left: 100,
        right: 300,
        top: 700
      });
      renderProvider();
      // The room the card needs under the target: its own height, the gap above it, and the margin.
      await waitFor(() => expect(scroller.scrollTop).toBe(700 - (window.innerHeight - 96 - 60)));
    });

    it('should leave the page where it is when the card already has room on the side it asked for', async () => {
      stubPopoverSize(120, 60);
      const { scroller } = addTargetInScroller('<div id="sidebar-branding-container"></div>', {
        bottom: 80,
        left: 100,
        right: 300,
        top: 50
      });
      renderProvider();
      await waitFor(() => expect(popoverPosition('Welcome to Open Data Capture 👋')).toEqual({ x: 100, y: 100 }));
      expect(scroller.scrollTop).toBe(0);
    });

    it('should move the card above a target the viewport would otherwise push it back over', async () => {
      stubPopoverSize(120, 60);
      // Below the fold on a page that cannot scroll, which is where the sidebar's own items sit.
      addTarget('<div id="sidebar-branding-container"></div>', { bottom: 760, left: 100, right: 300, top: 700 });
      renderProvider();
      await waitFor(() => {
        expect(popoverPosition('Welcome to Open Data Capture 👋')).toEqual({ x: 100, y: 700 - 60 - 20 });
      });
    });

    it('should keep the side the step asked for when no other side clears the target either', async () => {
      stubPopoverSize(120, 60);
      // Taller and wider than the viewport can hold beside a card: every side is over it.
      addTarget('<div id="sidebar-branding-container"></div>', {
        bottom: window.innerHeight,
        left: 0,
        right: window.innerWidth,
        top: 0
      });
      renderProvider();
      await waitFor(() => {
        expect(popoverPosition('Welcome to Open Data Capture 👋')).toEqual({ x: 16, y: window.innerHeight - 76 });
      });
    });

    it('should not spotlight a target that arrives after the walkthrough has closed', async () => {
      const { unmount } = renderProvider();
      await flushStep();
      const { target } = addTarget('<div id="sidebar-branding-container"></div>');
      unmount();
      await act(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 100);
        });
      });
      expect(target.getAttribute('data-spotlight')).toBeNull();
    });

    it('should start an example session before showing the session in progress', async () => {
      const { target } = addTarget('<div id="current-session-card"></div>');
      renderProvider();
      clickNext(10);
      expect(screen.getByText('Session in Progress')).toBeTruthy();
      expect(mocks.store.startSession).toHaveBeenCalledWith(expect.objectContaining({ id: '123', subjectId: '123' }));
      await waitFor(() => expect(target.getAttribute('data-spotlight')).toBe('true'));
    });

    it('should not offer to go back from the first step', () => {
      renderProvider();
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    });

    it('should return to the previous step when the user goes back', () => {
      renderProvider();
      clickNext();
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByText('Welcome to Open Data Capture 👋')).toBeTruthy();
    });

    it('should end the example session on the way back from the step that starts it, since the steps before it point at the form a session hides', () => {
      renderProvider();
      clickNext(10);
      expect(screen.getByText('Session in Progress')).toBeTruthy();
      expect(mocks.store.endSession).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByText('Type of Assessment')).toBeTruthy();
      expect(mocks.store.endSession).toHaveBeenCalledOnce();
    });

    it('should keep the example session on the way back from a later step, since the step arrived at is still in it', () => {
      renderProvider();
      clickNext(11);
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByText('Session in Progress')).toBeTruthy();
      expect(mocks.store.endSession).not.toHaveBeenCalled();
    });

    it('should leave a session the user has started alone when it closes', () => {
      renderProvider();
      mocks.store.currentSession = { id: 'session-1' };
      fireEvent.click(closeButton());
      expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith(null);
      expect(mocks.store.endSession).not.toHaveBeenCalled();
    });

    it('should end the example session and close when the user dismisses the walkthrough', () => {
      renderProvider();
      clickNext(10);
      fireEvent.click(closeButton());
      expect(mocks.store.endSession).toHaveBeenCalledOnce();
      expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith(null);
      expect(mocks.store.setIsWalkthroughComplete).not.toHaveBeenCalled();
    });

    it('should not navigate anywhere once dismissed, so the user keeps the page they closed it on', async () => {
      renderProvider();
      clickNext(2);
      await waitFor(() => expect(mocks.navigate).toHaveBeenCalled());
      mocks.navigate.mockClear();
      fireEvent.click(closeButton());
      await flushStep();
      expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it('should mark the walkthrough complete and close when the user asks not to see it again', () => {
      renderProvider();
      fireEvent.click(screen.getByRole('button', { name: "Don't Show Again" }));
      expect(mocks.store.setIsWalkthroughComplete).toHaveBeenCalledWith(true);
      expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith(null);
    });

    it('should end its own steps on the graph step when the gateway is disabled', () => {
      renderProvider();
      clickNext(STEP_COUNT_WITHOUT_GATEWAY - 1);
      expect(screen.getByText('Graph')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
    });

    it('should add an assignments step before the closing card when the gateway is enabled', () => {
      mocks.config.setup.isGatewayEnabled = true;
      renderProvider();
      clickNext(STEP_COUNT_WITHOUT_GATEWAY);
      expect(screen.getByText('Assignments')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
    });

    it('should close on a card of its own that thanks the user by name and links the documentation', () => {
      renderProvider();
      clickNext(STEP_COUNT_WITHOUT_GATEWAY);
      expect(screen.getByText('Tutorial Complete')).toBeTruthy();
      expect(screen.getByTestId('walkthrough-completion').textContent).toContain(
        'Thanks for completing the Welcome tutorial.'
      );
      expect(screen.getByRole('link', { name: DOCS_URL }).getAttribute('href')).toBe(DOCS_URL);
    });

    it('should keep its closing card on the page the tutorial ended on, so finishing moves nobody', async () => {
      renderProvider();
      clickNext(STEP_COUNT_WITHOUT_GATEWAY - 1);
      await flushStep();
      const lastStepDestination = mocks.navigate.mock.lastCall;
      clickNext();
      await flushStep();
      expect(mocks.navigate.mock.lastCall).toEqual(lastStepDestination);
    });

    it('should centre the closing card, which points at nothing on the page', async () => {
      stubPopoverSize(120, 60);
      renderProvider();
      clickNext(STEP_COUNT_WITHOUT_GATEWAY);
      await waitFor(() => {
        expect(popoverPosition('Tutorial Complete')).toEqual({
          x: (window.innerWidth - 120) / 2,
          y: (window.innerHeight - 60) / 2
        });
      });
      expect(console.error).not.toHaveBeenCalled();
    });

    it('should thank nobody before the closing card, which is where a tutorial is finished', () => {
      renderProvider();
      expect(screen.queryByTestId('walkthrough-completion')).toBeNull();
    });

    it('should hide the option not to show again on the last step, where done already completes it', () => {
      renderProvider();
      clickNext(STEP_COUNT_WITHOUT_GATEWAY);
      expect(screen.queryByRole('button', { name: "Don't Show Again" })).toBeNull();
    });

    it('should mark the walkthrough complete and close when the user finishes the last step', () => {
      renderProvider();
      clickNext(STEP_COUNT_WITHOUT_GATEWAY);
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(mocks.store.setIsWalkthroughComplete).toHaveBeenCalledWith(true);
      expect(mocks.store.endSession).toHaveBeenCalledOnce();
      expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith(null);
    });

    it('should close when the window is resized, since the spotlight positions would be stale', () => {
      renderProvider();
      clickNext(10);
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
      expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith(null);
      expect(mocks.store.endSession).toHaveBeenCalledOnce();
    });

    describe('while its card fades out', () => {
      const dismissByResizing = () => {
        mocks.isExitHeld = true;
        mocks.store.activeWalkthrough = 'REMOTE_ASSIGNMENT';
        const { rerender } = renderProvider();
        mocks.navigate.mockClear();
        act(() => {
          window.dispatchEvent(new Event('resize'));
        });
        mocks.isDesktop = false;
        mocks.store.activeWalkthrough = null;
        rerender(
          <WalkthroughProvider>
            <p>{CHILD_TEXT}</p>
          </WalkthroughProvider>
        );
      };

      it('should take its card out of use', () => {
        dismissByResizing();
        expect(screen.getByTestId('walkthrough-next').closest('[inert]')).toBeTruthy();
      });

      it('should not count as completed for a press of Done that still reaches it', () => {
        mocks.isExitHeld = true;
        const { rerender } = renderProvider();
        clickNext(STEP_COUNT_WITHOUT_GATEWAY);
        mocks.store.activeWalkthrough = null;
        rerender(
          <WalkthroughProvider>
            <p>{CHILD_TEXT}</p>
          </WalkthroughProvider>
        );
        fireEvent.click(screen.getByRole('button', { hidden: true, name: 'Done' }));
        expect(mocks.store.setIsWalkthroughComplete).not.toHaveBeenCalled();
        expect(mocks.store.setActiveWalkthrough).not.toHaveBeenCalledWith(null);
      });

      it('should ignore a resize, which could close the next tutorial', () => {
        mocks.isExitHeld = true;
        const { rerender } = renderProvider();
        mocks.store.activeWalkthrough = null;
        rerender(
          <WalkthroughProvider>
            <p>{CHILD_TEXT}</p>
          </WalkthroughProvider>
        );
        act(() => {
          window.dispatchEvent(new Event('resize'));
        });
        expect(mocks.store.setActiveWalkthrough).not.toHaveBeenCalledWith(null);
      });

      it('should run no step for a press of Next that still reaches it, as Enter can until the card loses focus', () => {
        dismissByResizing();
        clickNext();
        expect(mocks.store.startSession).not.toHaveBeenCalled();
        expect(mocks.navigate).not.toHaveBeenCalled();
      });

      it('should leave the keyboard to the page', () => {
        dismissByResizing();
        expect(fireEvent.keyDown(addFocusedPageControl(), { key: 'Enter' })).toBe(true);
      });
    });

    it('should stop the step it was setting up when dismissed, so the page it hands back is left alone', async () => {
      renderProvider();
      fireEvent.click(closeButton());
      const { target } = addTarget('<div id="sidebar-branding-container"></div>');
      await act(async () => {
        await new Promise((resolve) => {
          setTimeout(resolve, 100);
        });
      });
      expect(target.getAttribute('data-spotlight')).toBeNull();
    });
  });

  describe('Remote assignment walkthrough', () => {
    beforeEach(() => {
      mocks.config.setup.isGatewayEnabled = true;
      mocks.store.activeWalkthrough = 'REMOTE_ASSIGNMENT';
    });

    it('should begin at its own first step when it follows another tutorial, whose step it is not on', () => {
      mocks.store.activeWalkthrough = 'WELCOME';
      const { rerender } = renderProvider();
      clickNext(3);
      mocks.store.activeWalkthrough = 'REMOTE_ASSIGNMENT';
      rerender(
        <WalkthroughProvider>
          <p>{CHILD_TEXT}</p>
        </WalkthroughProvider>
      );
      expect(screen.getByText('Start With a Session')).toBeTruthy();
    });

    it('should start on the session a remote assignment belongs to', () => {
      renderProvider();
      expect(screen.getByText('Start With a Session')).toBeTruthy();
    });

    it('should start the example session before the remote assignment page, which sends a user with none away', async () => {
      renderProvider();
      clickNext();
      expect(mocks.store.startSession).toHaveBeenCalledWith(expect.objectContaining({ subjectId: '123' }));
      await waitFor(() => {
        expect(mocks.navigate).toHaveBeenLastCalledWith({
          search: undefined,
          to: '/session/remote-assignment'
        });
      });
    });

    it('should draw the create form instead of opening the real dialog, so the card stays in the accessibility tree', async () => {
      const { target } = addInstrumentCard();
      const clicks: string[] = [];
      target.addEventListener('click', () => clicks.push('instrument'));
      renderProvider();
      clickNext(4);
      await waitFor(() => expect(isSpotlit('[data-testid="assignment-preview"]')).toBe(true));
      expect(screen.getByTestId('assignment-preview-create')).toBeTruthy();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(clicks).toEqual([]);
      // The card's own controls answer to their roles, which a real modal over the page would hide.
      expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    });

    it('should show the link and management panels without creating a real assignment', async () => {
      renderProvider();
      clickNext(5);
      await waitFor(() => expect(isSpotlit('[data-testid="assignment-preview"]')).toBe(true));
      expect(screen.getByTestId('assignment-preview-qr')).toBeTruthy();
      expect(document.activeElement).toBe(screen.getByTestId('walkthrough-next'));
      clickNext(3);
      expect(screen.getByTestId('assignment-preview-management')).toBeTruthy();
    });

    it('should show email and language confirmation samples only when email is enabled', async () => {
      mocks.setupState.isMailEnabled = true;
      renderProvider();
      clickNext(6);
      await waitFor(() => expect(isSpotlit('[data-testid="assignment-preview"]')).toBe(true));
      expect(screen.getByTestId('assignment-preview-email')).toBeTruthy();
      clickNext();
      expect(screen.getByText('Send Anyway')).toBeTruthy();
      clickNext(4);
      expect(screen.getByTestId('walkthrough-completion')).toBeTruthy();
    });

    it('should name itself in the thanks on its closing card', () => {
      renderProvider();
      clickNext(9);
      expect(screen.getByTestId('walkthrough-completion').textContent).toContain(
        'Thanks for completing the Remote Assignment for One Subject tutorial.'
      );
    });

    it('should not offer to stop showing a tutorial that only opens when it is asked for', () => {
      renderProvider();
      expect(screen.queryByRole('button', { name: "Don't Show Again" })).toBeNull();
    });

    it('should close without completing the welcome walkthrough when the last step is finished', () => {
      renderProvider();
      clickNext(9);
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(mocks.store.setIsWalkthroughComplete).not.toHaveBeenCalled();
      expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith(null);
    });
  });

  describe('Bulk remote assignments walkthrough', () => {
    beforeEach(() => {
      mocks.config.setup.isGatewayEnabled = true;
      mocks.store.activeWalkthrough = 'BULK_REMOTE_ASSIGNMENTS';
    });

    it('should start on the page in no mode, so a batch the user had begun is never acted on', async () => {
      window.history.replaceState(null, '', '/group/remote-assignments?mode=create');
      renderProvider();
      await waitFor(() => {
        expect(mocks.navigate).toHaveBeenCalledWith({
          search: {},
          to: '/group/remote-assignments'
        });
      });
    });

    it('should not navigate when the user is already on the page in no mode', async () => {
      window.history.replaceState(null, '', '/group/remote-assignments');
      renderProvider();
      await flushStep();
      expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it('should open the wizard with the mode that creates assignments in the URL', async () => {
      renderProvider();
      clickNext();
      await waitFor(() => {
        expect(mocks.navigate).toHaveBeenLastCalledWith({
          search: { mode: 'create' },
          to: '/group/remote-assignments'
        });
      });
    });

    it('should return the wizard to its subjects screen for a user who steps back to it', async () => {
      const { target } = addTarget('<button data-testid="bulk-breadcrumb-SUBJECTS"></button>');
      target.addEventListener('click', () => addTarget('<div data-testid="bulk-source-step"></div>'));
      renderProvider();
      clickNext(2);
      await waitFor(() => expect(document.querySelector('[data-testid="bulk-source-step"]')).toBeTruthy());
    });

    it('should expand the email instructions after choosing subjects without collapsing them on return', async () => {
      mocks.setupState.isMailEnabled = true;
      addTarget('<div data-testid="bulk-source-step"></div>');
      const { target: subject } = addTarget(
        '<button data-testid="bulk-select-subject-1" data-state="unchecked"></button>'
      );
      subject.addEventListener('click', () => subject.setAttribute('data-state', 'checked'));
      const { target: section } = addTarget(
        '<div data-testid="email-list-upload"><button data-testid="email-list-upload-toggle"></button></div>'
      );
      const toggle = vi.fn(() => {
        section.insertAdjacentHTML('beforeend', '<button data-testid="email-list-download-template"></button>');
      });
      section.querySelector('button')!.addEventListener('click', toggle);
      addTarget('<button data-testid="bulk-use-selected-subjects"></button>');
      renderProvider();
      clickNext(4);
      await waitFor(() => expect(isSpotlit('[data-testid="email-list-upload"]')).toBe(true));
      expect(subject.getAttribute('data-state')).toBe('checked');
      expect(screen.getByText('Emails for Assignment Links')).toBeTruthy();
      clickNext();
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      await waitFor(() => expect(isSpotlit('[data-testid="email-list-upload"]')).toBe(true));
      expect(toggle).toHaveBeenCalledOnce();
    });

    it('should spotlight Email All after sharing links when email is enabled', async () => {
      mocks.setupState.isMailEnabled = true;
      renderProvider();
      clickNext(11);
      expect(screen.getByText('Email All')).toBeTruthy();
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-links-preview-email"]')).toBe(true));
      expect(mocks.navigate).toHaveBeenLastCalledWith({
        search: {},
        to: '/group/remote-assignments'
      });
      clickNext();
      expect(screen.getByText('Send the Emails')).toBeTruthy();
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-email-preview"]')).toBe(true));
      expect(screen.getByTestId('bulk-email-preview').hasAttribute('inert')).toBe(true);
      clickNext();
      expect(screen.getByTestId('walkthrough-completion')).toBeTruthy();
    });

    it('should skip email instructions when the instance cannot send email', () => {
      renderProvider();
      clickNext(4);
      expect(screen.queryByText('Emails for Assignment Links')).toBeNull();
      expect(screen.getByText('Continue With Selected')).toBeTruthy();
    });

    it('should carry the wizard to its instruments screen by choosing a subject and continuing', async () => {
      // As the wizard behaves: the button that carries the batch forward is disabled until a subject
      // is ticked, so the step cannot reach the instruments screen without ticking one first.
      const { target: subject } = addTarget(
        '<button data-testid="bulk-select-subject-1" data-state="unchecked"></button>'
      );
      const { target: next } = addTarget('<button disabled data-testid="bulk-use-selected-subjects"></button>');
      subject.addEventListener('click', () => {
        subject.setAttribute('data-state', 'checked');
        next.removeAttribute('disabled');
      });
      next.addEventListener('click', () => {
        addTarget('<div data-testid="bulk-timepoints-step"></div>');
        addTarget(
          '<div data-testid="bulk-instrument-field"><button data-testid="bulk-instrument-select"></button></div>'
        );
      });
      renderProvider();
      clickNext(5);
      expect(screen.getByText('Choose Instruments')).toBeTruthy();
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-instrument-field"]')).toBe(true));
      expect(subject.getAttribute('data-state')).toBe('checked');
    });

    it('should not tick a second subject when the wizard already holds a selection', async () => {
      addTarget('<button data-testid="bulk-select-subject-1" data-state="checked"></button>');
      const { target } = addTarget('<button data-testid="bulk-select-subject-2" data-state="unchecked"></button>');
      target.addEventListener('click', () => addTarget('<div id="extra-ticked"></div>'));
      const next = addTarget('<button data-testid="bulk-use-selected-subjects"></button>');
      next.target.addEventListener('click', () => {
        addTarget('<div data-testid="bulk-timepoints-step"></div>');
        addTarget(
          '<div data-testid="bulk-instrument-field"><button data-testid="bulk-instrument-select"></button></div>'
        );
      });
      renderProvider();
      clickNext(5);
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-instrument-field"]')).toBe(true));
      expect(document.querySelector('#extra-ticked')).toBeNull();
    });

    it('should leave the wizard where it is when the instruments screen is already showing', async () => {
      // The instruments screen replaces the subject picker, so only its own controls are on the page.
      const { target } = addTarget('<button data-testid="bulk-use-selected-subjects"></button>');
      target.addEventListener('click', () => addTarget('<div id="continued-again"></div>'));
      addTarget('<div data-testid="bulk-timepoints-step"></div>');
      addTarget(
        '<div data-testid="bulk-instrument-field"><button data-testid="bulk-instrument-select"></button></div>'
      );
      renderProvider();
      clickNext(5);
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-instrument-field"]')).toBe(true));
      expect(document.querySelector('#continued-again')).toBeNull();
    });

    it('should open the sidebar down to the two options the first card names, which start out of sight', async () => {
      // As the sidebar behaves: both groups are collapsed on this page, and each reveals the next.
      addTarget('<div data-testid="remote-assignments-landing"></div>');
      const { target: group } = addTarget(
        '<div data-testid="nav-group-group-actions"><button aria-expanded="false"></button></div>'
      );
      group.querySelector('button')!.addEventListener('click', () => {
        const { target: subgroup } = addTarget(
          '<div data-testid="nav-group-remote-assignments"><button aria-expanded="false"></button></div>'
        );
        subgroup
          .querySelector('button')!
          .addEventListener('click', () => addTarget('<button data-nav-url="/group/remote-assignments"></button>'));
      });
      renderProvider();
      await waitFor(() => {
        expect(document.querySelector('button[data-nav-url="/group/remote-assignments"]')).toBeTruthy();
      });
      expect(isSpotlit('[data-testid="nav-group-group-actions"]')).toBe(true);
    });

    it('should not touch the sidebar until its own page is showing, whose group the sidebar shuts on arrival', async () => {
      // Coming back from the wizard, the sidebar still holds that page's open group with these two
      // options already in it, and shuts it as the navigation lands: acting on that is acting on a
      // page that is going away.
      const { target: group } = addTarget(
        '<div data-testid="nav-group-group-actions"><button aria-expanded="false"></button></div>'
      );
      group.querySelector('button')!.addEventListener('click', () => addTarget('<div id="group-opened"></div>'));
      renderProvider();
      await flushStep();
      expect(document.querySelector('#group-opened')).toBeNull();
    });

    it('should draw the review screen rather than open it, so no batch is left assembled behind it', async () => {
      // Reaching the real screen means assembling a real batch, which a user who dismissed the
      // tutorial there would be left holding one click from being created.
      const { target: review } = addTarget('<button data-testid="bulk-confirm-timepoints"></button>');
      review.addEventListener('click', () => addTarget('<div id="went-to-review"></div>'));
      renderProvider();
      clickNext(7);
      expect(screen.getByTestId('bulk-review-preview')).toBeTruthy();
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-review-preview-checks"]')).toBe(true));
      expect(document.querySelector('#went-to-review')).toBeNull();
    });

    it('should leave the wizard for the page in no mode on the drawn steps, so it holds no batch', async () => {
      renderProvider();
      clickNext(7);
      await waitFor(() => {
        expect(mocks.navigate).toHaveBeenLastCalledWith({
          search: {},
          to: '/group/remote-assignments'
        });
      });
    });

    it('should point that drawing at Create Assignments on the step which describes that button', async () => {
      renderProvider();
      clickNext(8);
      expect([...screen.getByTestId('bulk-review-preview-create').classList]).toContain('ring-2');
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-review-preview-create"]')).toBe(true));
    });

    it('should draw the screen the wizard ends on, which creating a real batch is the only way to', async () => {
      renderProvider();
      clickNext(9);
      expect(screen.getByTestId('bulk-links-preview')).toBeTruthy();
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-links-preview-actions"]')).toBe(true));
    });

    it('should lay a drawn screen over the page’s own content, so it reads as the page itself', async () => {
      const content = document.createElement('main');
      vi.spyOn(content, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ height: 400, width: 800, x: 300, y: 50 })
      );
      document.body.append(content);
      renderProvider();
      clickNext(9);
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-links-preview-actions"]')).toBe(true));
      expect(screen.getByTestId('walkthrough-stage').getAttribute('style')).toBe(
        'height: 400px; left: 300px; top: 50px; width: 800px;'
      );
    });

    it('should hold a drawn screen inside the window, so a page taller than it does not centre below the fold', async () => {
      const content = document.createElement('main');
      // A page scrolled past its first screen: `main` starts above the window and ends below it.
      vi.spyOn(content, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ height: 3000, width: 800, x: 300, y: -500 })
      );
      document.body.append(content);
      renderProvider();
      clickNext(9);
      await waitFor(() => expect(isSpotlit('[data-testid="bulk-links-preview-actions"]')).toBe(true));
      expect(screen.getByTestId('walkthrough-stage').getAttribute('style')).toBe(
        `height: ${window.innerHeight}px; left: 300px; top: 0px; width: 800px;`
      );
    });

    it('should draw nothing over a step that describes the real page', () => {
      renderProvider();
      expect(screen.queryByTestId('walkthrough-stage')).toBeNull();
    });

    it('should end on the page in no mode, so the wizard is unmounted with whatever it held', async () => {
      renderProvider();
      clickNext(9);
      await waitFor(() => {
        expect(mocks.navigate).toHaveBeenLastCalledWith({
          search: {},
          to: '/group/remote-assignments'
        });
      });
    });

    it("should navigate to a step's page without waiting for the work that brings its screen into view", async () => {
      // This step waits for a breadcrumb the fixture never provides, so the navigation would be a
      // second behind if it were made after that wait rather than before it.
      renderProvider();
      clickNext(1);
      await flushStep();
      mocks.navigate.mockClear();
      clickNext();
      await flushStep();
      expect(mocks.navigate).toHaveBeenCalledOnce();
    });

    it('should name itself in the thanks on its closing card', () => {
      renderProvider();
      clickNext(10);
      expect(screen.getByTestId('walkthrough-completion').textContent).toContain(
        'Thanks for completing the Remote Assignments for a Group tutorial.'
      );
    });

    it('should end its own steps on the one link each subject is given', () => {
      renderProvider();
      clickNext(9);
      expect(screen.getByText('Share Assignment Links')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
    });
  });

  describe('Manage group walkthrough', () => {
    beforeEach(() => {
      mocks.store.activeWalkthrough = 'MANAGE_GROUP';
    });

    it('should start on the dashboard, where the group being worked in is named', async () => {
      addTarget('<div data-testid="group-switcher"></div>');
      renderProvider();
      await waitFor(() => expect(isSpotlit('[data-testid="group-switcher"]')).toBe(true));
      expect(screen.getByText('Your Group')).toBeTruthy();
      expect(mocks.navigate).toHaveBeenCalledWith({ search: undefined, to: '/dashboard' });
    });

    it('should say that a deployed demo shows a group rather than opening it for editing', () => {
      mocks.setupState.isDemo = true;
      vi.stubEnv('PROD', true);
      renderProvider();
      expect(screen.getByText(/cannot be changed/)).toBeTruthy();
    });

    it('should not mention a demo on an instance that is not one', () => {
      renderProvider();
      expect(screen.queryByText(/cannot be changed/)).toBeNull();
    });

    it('should open the page the group is managed from before describing its settings', async () => {
      renderProvider();
      clickNext(2);
      await waitFor(() => {
        expect(mocks.navigate).toHaveBeenLastCalledWith({
          search: undefined,
          to: '/group/manage'
        });
      });
      expect(screen.getByText('Manage Group')).toBeTruthy();
    });

    it('should draw the Create Series pop-up rather than opening the real one', async () => {
      renderProvider();
      clickNext(5);
      await waitFor(() => expect(isSpotlit('[data-testid="create-series-preview"]')).toBe(true));
      expect(screen.getByTestId('walkthrough-stage').contains(screen.getByTestId('create-series-preview'))).toBe(true);
      expect(screen.getByText('Build the Series')).toBeTruthy();
    });

    it('should spotlight the submit button that writes every change on the page at once', async () => {
      addTarget('<form data-testid="group-settings-form"><button type="submit"></button></form>');
      renderProvider();
      clickNext(12);
      await waitFor(() => {
        expect(isSpotlit('[data-testid="group-settings-form"] button[type="submit"]')).toBe(true);
      });
      expect(screen.getByText('Saving Your Changes')).toBeTruthy();
    });

    it('should end on the card about saving, since the templates it used to reach are their own tutorial', () => {
      mocks.setupState.isMailEnabled = true;
      mocks.config.setup.isGatewayEnabled = true;
      renderProvider();
      clickNext(13);
      expect(screen.queryByText('Email Templates')).toBeNull();
      expect(screen.getByTestId('walkthrough-completion')).toBeTruthy();
    });

    it('should name itself in the thanks on its closing card', () => {
      renderProvider();
      clickNext(13);
      expect(screen.getByTestId('walkthrough-completion').textContent).toContain(
        'Thanks for completing the Managing Your Group tutorial.'
      );
    });
  });

  describe('Email templates walkthrough', () => {
    beforeEach(() => {
      mocks.store.activeWalkthrough = 'EMAIL_TEMPLATES';
      mocks.setupState.isMailEnabled = true;
      mocks.config.setup.isGatewayEnabled = true;
    });

    it('should open the templates page from the sidebar item that reaches it', async () => {
      addTarget('<button data-nav-url="/group/email-templates"></button>');
      renderProvider();
      await waitFor(() => expect(isSpotlit('button[data-nav-url="/group/email-templates"]')).toBe(true));
      expect(screen.getByText('Email Templates')).toBeTruthy();
      expect(mocks.navigate).toHaveBeenCalledWith({
        search: undefined,
        to: '/group/email-templates'
      });
    });

    it('should describe the message a subject receives, then the form a group writes its own in', async () => {
      addTarget('<div data-testid="template-row"></div>');
      addTarget('<form data-testid="template-create-form"></form>');
      renderProvider();
      clickNext();
      await waitFor(() => expect(isSpotlit('[data-testid="template-row"]')).toBe(true));
      expect(screen.getByText('The Default Message')).toBeTruthy();
      clickNext();
      await waitFor(() => expect(isSpotlit('[data-testid="template-create-form"]')).toBe(true));
      expect(screen.getByText('A Template of Your Own')).toBeTruthy();
    });

    it('should point at the placeholders and the button that saves, each on a card of its own', async () => {
      addTarget('<div data-testid="template-create-insert"></div>');
      addTarget('<button data-testid="template-create-submit"></button>');
      renderProvider();
      clickNext(3);
      await waitFor(() => expect(isSpotlit('[data-testid="template-create-insert"]')).toBe(true));
      expect(screen.getByText('The Link and Its Expiry')).toBeTruthy();
      clickNext();
      await waitFor(() => expect(isSpotlit('[data-testid="template-create-submit"]')).toBe(true));
      expect(screen.getByText('Add the Template')).toBeTruthy();
    });

    it('should draw the row and the dialog a group with its own template would have', async () => {
      renderProvider();
      clickNext(5);
      await waitFor(() => expect(isSpotlit('[data-testid="template-preview-edit"]')).toBe(true));
      expect(screen.getByTestId('walkthrough-stage').contains(screen.getByTestId('template-preview-row'))).toBe(true);
      clickNext();
      await waitFor(() => expect(isSpotlit('[data-testid="template-preview-edit-dialog"]')).toBe(true));
      expect(screen.getByText('Editing the Message')).toBeTruthy();
    });

    it('should end on the trash can, which deletes a template once it is confirmed', async () => {
      renderProvider();
      clickNext(7);
      await waitFor(() => expect(isSpotlit('[data-testid="template-preview-delete"]')).toBe(true));
      expect(screen.getByText('Deleting a Template')).toBeTruthy();
    });

    it('should name itself in the thanks on its closing card', () => {
      renderProvider();
      clickNext(8);
      expect(screen.getByTestId('walkthrough-completion').textContent).toContain(
        'Thanks for completing the Group Email Templates tutorial.'
      );
    });
  });
});
