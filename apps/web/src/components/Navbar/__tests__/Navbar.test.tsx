import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ClipboardListIcon, DatabaseIcon, LayersIcon, UsersIcon } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import type { NavItem } from '@/hooks/useNavItems';

import { Navbar } from '../Navbar';

import '@/services/i18n';

const mocks = vi.hoisted(() => {
  const navItems: NavItem[][] = [];
  const store: { currentSession: null | { id: string; subject: { id: string } }; endSession: Mock } = {
    currentSession: null,
    endSession: vi.fn()
  };
  return {
    isDesktop: false,
    isGroupSwitcherVisible: false,
    navigate: vi.fn(),
    navItems,
    pathname: '/',
    search: {},
    store
  };
});

vi.mock('@tanstack/react-router', () => ({
  useLocation: () => ({ pathname: mocks.pathname, search: mocks.search }),
  useNavigate: () => mocks.navigate
}));

vi.mock('@/store', () => ({
  useAppStore: (selector: (store: typeof mocks.store) => unknown) => selector(mocks.store)
}));

vi.mock('@/hooks/useNavItems', () => ({ useNavItems: () => mocks.navItems }));
vi.mock('@/hooks/useIsDesktop', () => ({ useIsDesktop: () => mocks.isDesktop }));
vi.mock('@/hooks/useSetupStateQuery', () => ({
  useSetupStateQuery: () => ({ data: { activeLanguages: ['en', 'fr'] } })
}));
vi.mock('@/components/GroupSwitcher', () => ({
  GroupSwitcher: () => <div data-testid="group-switcher" />,
  useIsGroupSwitcherVisible: () => mocks.isGroupSwitcherVisible
}));
vi.mock('@/components/UserDropup', () => ({ UserDropup: () => <div data-testid="user-dropup" /> }));

const globalItems: NavItem[] = [
  { icon: DatabaseIcon, label: 'Data Hub', url: '/datahub' },
  {
    children: [{ icon: UsersIcon, label: 'Users', search: { role: 'admin' }, url: '/admin/users' }],
    icon: LayersIcon,
    label: 'Administration'
  }
];

const sessionItems: NavItem[] = [
  { disabled: true, icon: ClipboardListIcon, label: 'Instruments', url: '/instruments/accessible-instruments' }
];

const openMenu = () => fireEvent.click(screen.getByTestId('navbar-menu-trigger'));
const navButton = (url: string) => screen.getByTestId(`nav-button-${url}`);
const endSessionButton = () => screen.getByTestId('nav-button-#');
const isMenuOpen = () => screen.queryByRole('dialog') !== null;

describe('Navbar', () => {
  beforeEach(() => {
    mocks.isDesktop = false;
    mocks.isGroupSwitcherVisible = false;
    mocks.navItems = [globalItems, sessionItems];
    mocks.store.currentSession = null;
    mocks.navigate.mockReset().mockResolvedValue(undefined);
    mocks.store.endSession.mockReset();
    mocks.pathname = '/';
  });

  afterEach(cleanup);

  it('should keep the navigation sheet closed until the menu is opened', () => {
    render(<Navbar />);
    expect(isMenuOpen()).toBe(false);
    openMenu();
    expect(navButton('/datahub')).toBeTruthy();
  });

  it('should name the menu trigger, so it is announced as more than "button"', () => {
    render(<Navbar />);
    expect(screen.getByTestId('navbar-menu-trigger')).toBe(screen.getByRole('button', { name: 'Open Menu' }));
  });

  it('should render a single menu trigger, so no second one takes a tab stop hidden under the bar', () => {
    render(<Navbar />);
    expect(screen.getAllByRole('button')).toEqual([screen.getByTestId('navbar-menu-trigger')]);
  });

  it('should return focus to the menu trigger when the sheet is dismissed', async () => {
    render(<Navbar />);
    openMenu();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('navbar-menu-trigger')));
  });

  it('should close the sheet and navigate when a link is clicked', () => {
    render(<Navbar />);
    openMenu();
    fireEvent.click(navButton('/datahub'));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/datahub' });
    expect(isMenuOpen()).toBe(false);
  });

  it('should close the sheet and navigate with the search params when a grouped link is clicked', () => {
    render(<Navbar />);
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Administration' }));
    fireEvent.click(navButton('/admin/users'));
    expect(mocks.navigate).toHaveBeenCalledWith({ search: { role: 'admin' }, to: '/admin/users' });
    expect(isMenuOpen()).toBe(false);
  });

  // The browser encodes an accent that the router's pathname, and so the url of the link, holds as it is.
  it('should highlight the link for the page the router reports', () => {
    const url = '/datahub/subjects/Équipe%24001/table';
    mocks.navItems = [[{ icon: DatabaseIcon, label: 'View Current Subject', url }]];
    mocks.pathname = url;
    render(<Navbar />);
    openMenu();
    expect([...navButton(url).classList]).toContain('bg-slate-200');
  });

  it('should disable a disabled link that is not the current page', () => {
    render(<Navbar />);
    openMenu();
    expect(navButton('/instruments/accessible-instruments').hasAttribute('disabled')).toBe(true);
  });

  it('should keep a disabled link enabled while it is the current page, so the user is not stranded', () => {
    mocks.pathname = '/instruments/accessible-instruments';
    render(<Navbar />);
    openMenu();
    expect(navButton('/instruments/accessible-instruments').hasAttribute('disabled')).toBe(false);
  });

  it('should append the end session button to the last group only', () => {
    render(<Navbar />);
    openMenu();
    expect(endSessionButton().parentElement!.contains(navButton('/instruments/accessible-instruments'))).toBe(true);
    expect(endSessionButton().parentElement!.contains(navButton('/datahub'))).toBe(false);
  });

  it('should name the subject of the session in progress, as the desktop sidebar does', () => {
    mocks.store.currentSession = { id: 'session-1', subject: { id: 'Group_One$abc' } };
    render(<Navbar />);
    openMenu();
    expect(screen.getByTestId('current-session-info').textContent).toBe('ID: abc');
  });

  it('should disable the end session button when no session is active', () => {
    render(<Navbar />);
    openMenu();
    expect(endSessionButton().hasAttribute('disabled')).toBe(true);
  });

  it('should ask for confirmation before ending the session, so a stray tap cannot discard an instrument in progress', () => {
    mocks.store.currentSession = { id: 'session-1', subject: { id: 'Group_One$abc' } };
    render(<Navbar />);
    openMenu();
    fireEvent.click(endSessionButton());
    expect(screen.getByText('End Session')).toBeTruthy();
    expect(mocks.store.endSession).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('should end the session, go to the start page and close the sheet once the end is confirmed', async () => {
    mocks.store.currentSession = { id: 'session-1', subject: { id: 'Group_One$abc' } };
    render(<Navbar />);
    openMenu();
    fireEvent.click(endSessionButton());
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(mocks.store.endSession).toHaveBeenCalledOnce();
    expect(mocks.navigate).toHaveBeenCalledWith({ ignoreBlocker: true, to: '/session/start-session' });
    await waitFor(() => expect(isMenuOpen()).toBe(false));
  });

  it('should show the group switcher in the sheet when there is a group to switch between', () => {
    mocks.isGroupSwitcherVisible = true;
    render(<Navbar />);
    openMenu();
    expect(screen.getByTestId('group-switcher')).toBeTruthy();
  });

  it('should not show the group switcher when there is no group to switch between', () => {
    render(<Navbar />);
    openMenu();
    expect(screen.queryByTestId('group-switcher')).toBeNull();
  });

  it('should offer the active languages in the sheet footer', () => {
    render(<Navbar />);
    openMenu();
    expect(screen.getByTestId('language-toggle')).toBeTruthy();
  });

  it('should close the sheet when the viewport grows to desktop size, so it does not linger beside the sidebar', () => {
    const { rerender } = render(<Navbar />);
    openMenu();
    expect(isMenuOpen()).toBe(true);
    mocks.isDesktop = true;
    rerender(<Navbar />);
    expect(isMenuOpen()).toBe(false);
  });
});
