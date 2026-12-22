import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ActiveWalkthrough } from '@/store/types';

import { UserDropup } from '../UserDropup';

import '@/services/i18n';

type MockStore = {
  currentSession: null | { id: string };
  currentUser: null | { username: string };
  logout: () => void;
  setActiveWalkthrough: (activeWalkthrough: ActiveWalkthrough) => void;
};

const mocks = vi.hoisted(() => {
  const store: MockStore = {
    currentSession: null,
    currentUser: { username: 'jane.doe' },
    logout: vi.fn(),
    setActiveWalkthrough: vi.fn()
  };
  return { isStartingSession: false, navigate: vi.fn(), store };
});

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => mocks.navigate
}));

vi.mock('@/hooks/useIsStartingSession', () => ({ useIsStartingSession: () => mocks.isStartingSession }));

vi.mock('@/store', () => ({
  useAppStore: (selector: (store: typeof mocks.store) => unknown) => selector(mocks.store)
}));

const openMenu = () => {
  render(<UserDropup surface="sidebar" />);
  fireEvent.keyDown(screen.getByTestId('user-dropup-trigger'), { key: 'Enter' });
};

describe('UserDropup', () => {
  beforeEach(() => {
    mocks.isStartingSession = false;
    mocks.store.currentSession = null;
    mocks.store.currentUser = { username: 'jane.doe' };
    mocks.navigate.mockReset();
    vi.mocked(mocks.store.logout).mockReset();
    vi.mocked(mocks.store.setActiveWalkthrough).mockReset();
  });

  afterEach(cleanup);

  it('should name the signed-in user on the trigger, so they can tell whose account is open', () => {
    render(<UserDropup surface="sidebar" />);
    expect(screen.getByTestId('user-dropup-trigger').textContent).toContain('jane.doe');
  });

  it('should keep the menu closed until the trigger is activated', () => {
    render(<UserDropup surface="sidebar" />);
    expect(screen.queryByTestId('user-dropup-menu')).toBeNull();
  });

  it('should label the open menu with the username', () => {
    openMenu();
    expect(screen.getByTestId('user-dropup-menu').textContent).toContain('jane.doe');
  });

  it('should render no username while no user is signed in', () => {
    mocks.store.currentUser = null;
    render(<UserDropup surface="sidebar" />);
    expect(screen.getByTestId('user-dropup-trigger').textContent).toBe('');
  });

  it('should navigate to the about page', () => {
    openMenu();
    fireEvent.click(screen.getByTestId('user-dropup-about'));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/about' });
  });

  it("should navigate to the user's account page", () => {
    openMenu();
    fireEvent.click(screen.getByTestId('user-dropup-account'));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/user' });
  });

  it('should open the menu of tutorials, so the user chooses which one to run', () => {
    openMenu();
    fireEvent.click(screen.getByTestId('user-dropup-tutorial'));
    expect(mocks.store.setActiveWalkthrough).toHaveBeenCalledWith('PICKER');
  });

  it('should disable the tutorial during a session, since the walkthrough would navigate away from it', () => {
    mocks.store.currentSession = { id: 'session-1' };
    openMenu();
    expect(screen.getByTestId('user-dropup-tutorial').hasAttribute('data-disabled')).toBe(true);
  });

  it('should disable the tutorial while a session is being started, since it would take the user away from the details', () => {
    mocks.isStartingSession = true;
    openMenu();
    expect(screen.getByTestId('user-dropup-tutorial').hasAttribute('data-disabled')).toBe(true);
  });

  it('should leave the tutorial enabled outside a session', () => {
    openMenu();
    expect(screen.getByTestId('user-dropup-tutorial').hasAttribute('data-disabled')).toBe(false);
  });

  it('should draw the drawer menu light with dark variants, so it follows the theme the sidebar ignores', () => {
    render(<UserDropup surface="drawer" />);
    fireEvent.keyDown(screen.getByTestId('user-dropup-trigger'), { key: 'Enter' });
    const { classList } = screen.getByTestId('user-dropup-menu');
    expect([classList.contains('bg-white'), classList.contains('dark:bg-slate-800')]).toEqual([true, true]);
  });

  it('should log the user out', () => {
    openMenu();
    fireEvent.click(screen.getByTestId('user-dropup-logout'));
    expect(mocks.store.logout).toHaveBeenCalledOnce();
  });
});
