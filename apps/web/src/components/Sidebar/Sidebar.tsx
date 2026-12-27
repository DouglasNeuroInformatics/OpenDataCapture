import { ThemeToggle } from '@douglasneuroinformatics/libui/components';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { Branding, LanguageToggle } from '@opendatacapture/react-core';
import { useLocation } from '@tanstack/react-router';

import { useNavItems } from '@/hooks/useNavItems';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { NAV_SURFACE_CLASSES } from '@/utils/nav-surface';

import { CurrentSessionCard } from '../CurrentSessionCard';
import { EndSessionButton } from '../EndSessionButton';
import { GroupSwitcher, useIsGroupSwitcherVisible } from '../GroupSwitcher';
import { NavButton } from '../NavButton';
import { NavGroup } from '../NavGroup';
import { UserDropup } from '../UserDropup';

export const Sidebar = () => {
  const isGroupSwitcherVisible = useIsGroupSwitcherVisible();
  const navItems = useNavItems();
  const location = useLocation();
  const { activeLanguages } = useSetupStateQuery().data;

  return (
    <div
      className="flex h-screen w-76 flex-col bg-slate-900 px-3 py-2 text-slate-100 shadow-lg dark:border-r dark:border-slate-700"
      data-testid="sidebar"
    >
      <div data-testid="sidebar-branding-container" id="sidebar-branding-container">
        <Branding className="h-12" fontSize="md" logoVariant="light" />
      </div>
      <hr className="my-2 h-px border-none bg-slate-700" />
      {isGroupSwitcherVisible && (
        <div className="mb-2">
          <GroupSwitcher surface="sidebar" />
          <hr className="mt-2 h-px border-none bg-slate-700" />
        </div>
      )}
      <nav className="flex min-h-0 flex-1 scrollbar-none flex-col divide-y divide-slate-700 overflow-y-auto">
        {navItems.map((items, i) => (
          <div className="flex flex-col py-1 first:pt-0 last:pb-0" key={i}>
            {items.map(({ disabled, testId, url, ...props }) => {
              return props.children ? (
                <NavGroup
                  icon={props.icon}
                  items={props.children}
                  key={props.label}
                  label={props.label}
                  testId={testId}
                />
              ) : (
                <NavButton
                  disabled={disabled && location.pathname !== url}
                  isActive={location.pathname === url}
                  key={url}
                  url={url!}
                  {...props}
                />
              );
            })}
            {i === navItems.length - 1 && <EndSessionButton />}
          </div>
        ))}
      </nav>
      <CurrentSessionCard id="current-session-card" surface="sidebar" />
      <hr className="my-1 h-px border-none bg-slate-700" />
      <div className="flex items-center justify-between py-2">
        <UserDropup surface="sidebar" />
        <div className="flex h-full items-center gap-2">
          <LanguageToggle
            activeLanguages={activeLanguages}
            contentClassName="bg-slate-800 border-slate-700 text-slate-300"
            itemClassName="bg-slate-800 hover:bg-slate-700 focus:bg-slate-700 focus:text-slate-100"
            triggerClassName={cn('hover:bg-slate-800 hover:text-slate-300', NAV_SURFACE_CLASSES.sidebar.ring)}
            variant="ghost"
          />
          <ThemeToggle
            className={cn('hover:bg-slate-800 hover:text-slate-300', NAV_SURFACE_CLASSES.sidebar.ring)}
            variant="ghost"
          />
        </div>
      </div>
    </div>
  );
};
