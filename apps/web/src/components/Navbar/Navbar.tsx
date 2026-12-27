import { useEffect, useState } from 'react';

import { Separator, Sheet, ThemeToggle } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { Branding, LanguageToggle } from '@opendatacapture/react-core';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { MenuIcon } from 'lucide-react';

import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useNavItems } from '@/hooks/useNavItems';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { NAV_SURFACE_CLASSES } from '@/utils/nav-surface';

import { CurrentSessionCard } from '../CurrentSessionCard';
import { EndSessionButton } from '../EndSessionButton';
import { GroupSwitcher, useIsGroupSwitcherVisible } from '../GroupSwitcher';
import { NavButton } from '../NavButton';
import { NavGroup } from '../NavGroup';
import { UserDropup } from '../UserDropup';

export const Navbar = () => {
  const isGroupSwitcherVisible = useIsGroupSwitcherVisible();
  const [isOpen, setIsOpen] = useState(false);
  const navItems = useNavItems();
  const location = useLocation();
  const { activeLanguages } = useSetupStateQuery().data;
  const { t } = useTranslation('layout');
  const navigate = useNavigate();

  // This is to prevent ugly styling when resizing the viewport
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (isDesktop) {
      setIsOpen(false);
    }
  }, [isDesktop]);

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <div
        className="fixed top-0 z-10 w-full bg-white/80 text-slate-700 shadow-sm backdrop-blur-lg dark:bg-slate-800/75 dark:text-slate-300"
        data-testid="navbar"
      >
        <div className="h-full w-full bg-inherit">
          <div className="container flex items-center justify-between bg-inherit py-2 font-medium">
            <Branding className="[&>span]:hidden" />
            <Sheet.Trigger
              aria-label={t({ en: 'Open Menu', es: 'Abrir el menú', fr: 'Ouvrir le menu' })}
              data-testid="navbar-menu-trigger"
              onClick={() => {
                setIsOpen(true);
              }}
            >
              <MenuIcon style={{ height: 28, width: 28 }} />
            </Sheet.Trigger>
          </div>
        </div>
      </div>
      <Sheet.Content className="flex h-full flex-col">
        <Sheet.Header>
          <Branding className="h-10" fontSize="md" />
        </Sheet.Header>
        {/* The mobile layout has no sidebar, so the nav sheet is the only place the control can live. */}
        {isGroupSwitcherVisible && (
          <div className="py-2">
            <GroupSwitcher surface="drawer" />
          </div>
        )}
        <Separator />
        <nav className="flex w-full grow flex-col divide-y divide-slate-200 overflow-auto dark:divide-slate-700">
          {navItems.map((items, i) => (
            <div className="flex flex-col py-1 first:pt-0 last:pb-0" key={i}>
              {items.map(({ disabled, testId, url, ...props }) => {
                return props.children ? (
                  <NavGroup
                    activeClassName="bg-slate-200 text-slate-900 dark:text-slate-100 dark:bg-slate-800"
                    childClassName="text-slate-700 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 hover:dark:text-slate-100"
                    className="text-slate-700 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 hover:dark:text-slate-100"
                    icon={props.icon}
                    items={props.children}
                    key={props.label}
                    label={props.label}
                    testId={testId}
                    onNavigate={(to, search) => {
                      setIsOpen(false);
                      void navigate({ search, to });
                    }}
                  />
                ) : (
                  <NavButton
                    activeClassName="bg-slate-200 text-slate-900 dark:text-slate-100 dark:bg-slate-800"
                    className="text-slate-700 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 hover:dark:text-slate-100"
                    disabled={disabled && location.pathname !== url}
                    isActive={location.pathname === url}
                    key={url}
                    url={url!}
                    onClick={() => {
                      setIsOpen(false);
                      void navigate({ to: url! });
                    }}
                    {...props}
                  />
                );
              })}
              {i === navItems.length - 1 && (
                <EndSessionButton
                  className="text-slate-700 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 hover:dark:text-slate-100"
                  onEnded={() => setIsOpen(false)}
                />
              )}
            </div>
          ))}
        </nav>
        <CurrentSessionCard surface="drawer" />
        <Sheet.Footer className="mt-auto">
          <div className="flex w-full justify-between gap-2 md:justify-end">
            <UserDropup surface="drawer" />
            <div className="flex gap-2">
              <LanguageToggle
                activeLanguages={activeLanguages}
                triggerClassName={NAV_SURFACE_CLASSES.drawer.ring}
                variant="outline"
              />
              <ThemeToggle className={NAV_SURFACE_CLASSES.drawer.ring} variant="outline" />
            </div>
          </div>
        </Sheet.Footer>
      </Sheet.Content>
    </Sheet>
  );
};
