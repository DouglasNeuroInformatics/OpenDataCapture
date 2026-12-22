import { useState } from 'react';

import { ArrowToggle, DropdownMenu } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { useNavigate } from '@tanstack/react-router';
import { Info, LogOutIcon, SchoolIcon, UserCogIcon } from 'lucide-react';

import { useIsStartingSession } from '@/hooks/useIsStartingSession';
import { useAppStore } from '@/store';
import { NAV_SURFACE_CLASSES } from '@/utils/nav-surface';
import type { NavSurface } from '@/utils/nav-surface';

import { UserIcon } from '../UserIcon';

type UserDropupProps = {
  surface: NavSurface;
};

export const UserDropup = ({ surface }: UserDropupProps) => {
  const currentUser = useAppStore((store) => store.currentUser);
  const currentSession = useAppStore((store) => store.currentSession);
  const logout = useAppStore((store) => store.logout);
  const setActiveWalkthrough = useAppStore((store) => store.setActiveWalkthrough);
  const isStartingSession = useIsStartingSession();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);

  const { t } = useTranslation();
  const classes = NAV_SURFACE_CLASSES[surface];

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenu.Trigger
        asChild
        className="flex items-center gap-1.5 focus-visible:ring-0"
        data-testid="user-dropup-trigger"
      >
        <ArrowToggle
          className={cn('flex flex-row-reverse items-center p-2', classes.hover)}
          isToggled={isOpen}
          position="right"
          rotation={-90}
          size="md"
        >
          <p className="ml-0.5">{currentUser?.username}</p>
          <UserIcon />
        </ArrowToggle>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="start"
        className={cn('w-56 shadow-md', classes.panel, classes.text)}
        data-testid="user-dropup-menu"
        side="top"
      >
        <DropdownMenu.Label className={classes.text}>{currentUser?.username}</DropdownMenu.Label>
        <DropdownMenu.Separator className={classes.divider} />
        <DropdownMenu.Group>
          <DropdownMenu.Item
            className={cn('gap-2 focus:ring-0', classes.hover, classes.focus)}
            data-testid="user-dropup-about"
            onClick={() => {
              void navigate({ to: '/about' });
            }}
          >
            <Info />
            {t({
              en: 'About',
              es: 'Acerca de',
              fr: 'À propos'
            })}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={cn('gap-2', classes.hover, classes.focus)}
            data-testid="user-dropup-account"
            onClick={() => {
              void navigate({ to: '/user' });
            }}
          >
            <UserCogIcon />
            {t('user.account')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={cn('gap-2', classes.hover, classes.focus)}
            data-testid="user-dropup-tutorial"
            disabled={currentSession !== null || isStartingSession}
            onClick={() => {
              setActiveWalkthrough('PICKER');
            }}
          >
            <SchoolIcon />
            {t({
              en: 'Tutorial',
              es: 'Tutorial',
              fr: 'Tutoriel'
            })}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={cn('gap-2 focus:ring-0', classes.hover, classes.focus)}
            data-testid="user-dropup-logout"
            onClick={logout}
          >
            <LogOutIcon />
            {t({
              en: 'Sign Out',
              es: 'Cerrar sesión',
              fr: 'Se déconnecter'
            })}
          </DropdownMenu.Item>
        </DropdownMenu.Group>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
