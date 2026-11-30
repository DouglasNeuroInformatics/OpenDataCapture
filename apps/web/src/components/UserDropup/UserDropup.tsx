import { useState } from 'react';

import { ArrowToggle, DropdownMenu } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { useNavigate } from '@tanstack/react-router';
import { Info, LogOutIcon, SchoolIcon, UserCogIcon } from 'lucide-react';

import { useAppStore } from '@/store';

import { UserIcon } from '../UserIcon';

type UserDropupProps = {
  className?: string;
  contentClassName?: string;
  itemClassName?: string;
  labelClassName?: string;
  separatorClassName?: string;
};

export const UserDropup = ({
  className,
  contentClassName,
  itemClassName,
  labelClassName,
  separatorClassName
}: UserDropupProps) => {
  const currentUser = useAppStore((store) => store.currentUser);
  const currentSession = useAppStore((store) => store.currentSession);
  const logout = useAppStore((store) => store.logout);
  const setIsWalkthroughOpen = useAppStore((store) => store.setIsWalkthroughOpen);
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);

  const { t } = useTranslation();

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenu.Trigger
        asChild
        className="flex items-center gap-1.5 focus-visible:ring-0"
        data-testid="user-dropup-trigger"
      >
        <ArrowToggle
          className={cn('flex flex-row-reverse items-center p-2 hover:bg-slate-700 hover:text-slate-100', className)}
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
        className={cn('w-56 border-slate-700 bg-slate-800 text-slate-300 shadow-md', contentClassName)}
        data-testid="user-dropup-menu"
        side="top"
      >
        <DropdownMenu.Label className={cn('text-slate-300', labelClassName)}>
          {currentUser?.username}
        </DropdownMenu.Label>
        <DropdownMenu.Separator className={cn('bg-slate-700', separatorClassName)} />
        <DropdownMenu.Group>
          <DropdownMenu.Item
            className={cn(
              'gap-2 hover:bg-slate-700 hover:text-slate-100 focus:bg-slate-700 focus:text-slate-100 focus:ring-0',
              itemClassName
            )}
            data-testid="user-dropup-about"
            onClick={() => {
              void navigate({ to: '/about' });
            }}
          >
            <Info />
            {t({
              en: 'About',
              es: 'Acerca de',
              fr: 'Information'
            })}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={cn(
              'gap-2 hover:bg-slate-700 hover:text-slate-100 focus:bg-slate-700 focus:text-slate-100',
              itemClassName
            )}
            data-testid="user-dropup-account"
            onClick={() => {
              void navigate({ to: '/user' });
            }}
          >
            <UserCogIcon />
            {t('user.account')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={cn(
              'gap-2 hover:bg-slate-700 hover:text-slate-100 focus:bg-slate-700 focus:text-slate-100',
              itemClassName
            )}
            data-testid="user-dropup-tutorial"
            disabled={currentSession !== null}
            onClick={() => {
              setIsWalkthroughOpen(true);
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
            className={cn(
              'gap-2 hover:bg-slate-700 hover:text-slate-100 focus:bg-slate-700 focus:text-slate-100 focus:ring-0',
              itemClassName
            )}
            data-testid="user-dropup-logout"
            onClick={logout}
          >
            <LogOutIcon />
            {t({
              en: 'Logout',
              es: 'Cerrar sesión',
              fr: 'Se déconnecter'
            })}
          </DropdownMenu.Item>
        </DropdownMenu.Group>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};
