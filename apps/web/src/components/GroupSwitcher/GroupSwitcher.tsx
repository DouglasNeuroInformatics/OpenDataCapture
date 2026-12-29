import { Select } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { useRouter } from '@tanstack/react-router';
import { StarIcon } from 'lucide-react';

import { useSwitchableGroups } from '@/hooks/useSwitchableGroups';
import { useAppStore } from '@/store';
import { NAV_SURFACE_CLASSES } from '@/utils/nav-surface';
import type { NavSurface } from '@/utils/nav-surface';

/**
 * Shared by both variants below, so a single-group user sees the same control as a multi-group one.
 * The `before:` pseudo-element is the sky accent bar down the left edge.
 */
const BASE_CLASSNAME =
  "relative h-auto w-full overflow-hidden border py-1.5 font-semibold before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-sky-400 before:content-['']";

/** The switcher's sky accent, which no other control on the surface carries. */
const ACCENT_CLASSES: { [K in NavSurface]: { control: string; label: string; toggle: string } } = {
  drawer: {
    control:
      'border-sky-300 bg-white text-slate-900 dark:border-sky-700 dark:bg-slate-800 dark:text-white [&>svg]:text-slate-900 dark:[&>svg]:text-white',
    label: 'text-sky-700 dark:text-sky-400',
    toggle:
      'border-sky-300 bg-white text-sky-700 hover:bg-slate-200 dark:border-sky-700 dark:bg-slate-800 dark:text-sky-400 dark:hover:bg-slate-700'
  },
  sidebar: {
    control: 'border-sky-700 bg-slate-800 text-white [&>svg]:text-white',
    label: 'text-sky-400',
    toggle: 'border-sky-700 bg-slate-800 text-sky-400 hover:bg-slate-700'
  }
};

type GroupSwitcherProps = {
  surface: NavSurface;
};

/**
 * The current group, and (when there is more than one to choose from) a control to switch between them.
 * Renders the control alone with no surrounding layout: the sidebar and the mobile nav sheet each place
 * it differently, so spacing belongs to the caller.
 */
export const GroupSwitcher = ({ surface }: GroupSwitcherProps) => {
  const changeGroup = useAppStore((store) => store.changeGroup);
  const currentGroup = useAppStore((store) => store.currentGroup);
  // Login restores a star only from the groups on the user's token, so an admin acting in a group they
  // do not belong to is offered no star that login would then ignore.
  const isCurrentGroupStarrable = useAppStore(
    (store) => store.currentUser?.groups.some((group) => group.id === store.currentGroup?.id) ?? false
  );
  const starredGroupId = useAppStore((store) => store.starredGroupId);
  const setStarredGroupId = useAppStore((store) => store.setStarredGroupId);
  const groups = useSwitchableGroups();
  const router = useRouter();
  const { t } = useTranslation();
  const classes = ACCENT_CLASSES[surface];

  if (groups.length === 0) {
    return null;
  }

  const label = (
    <span className={cn('text-[10px] font-medium tracking-tight', classes.label)}>
      {t({ en: 'Group', es: 'Grupo', fr: 'Groupe' })}
    </span>
  );

  // A user with exactly one group, already selected, has nothing to switch between, so show the group as
  // static text styled to match the trigger, rather than a select whose only option is the current value.
  if (groups.length === 1 && currentGroup) {
    return (
      <div
        className={cn(BASE_CLASSNAME, classes.control, 'flex flex-col items-start rounded-md px-3')}
        data-testid="group-switcher"
      >
        {label}
        <span className="text-[14px]">{currentGroup.name}</span>
      </div>
    );
  }

  const isCurrentGroupStarred = currentGroup?.id === starredGroupId;
  const starToggleLabel = isCurrentGroupStarred
    ? t({
        en: 'Stop opening this group at login',
        es: 'Dejar de abrir este grupo al iniciar sesión',
        fr: 'Ne plus ouvrir ce groupe à la connexion'
      })
    : t({
        en: 'Open this group at login',
        es: 'Abrir este grupo al iniciar sesión',
        fr: 'Ouvrir ce groupe à la connexion'
      });

  // An admin who belongs to no group starts with none selected. Radix shows the placeholder only for an
  // empty-string value; `undefined` would flip the select to uncontrolled once a group is chosen.
  return (
    <div className="flex w-full items-stretch gap-1">
      <Select
        value={currentGroup?.id ?? ''}
        onValueChange={(id) => {
          changeGroup(groups.find((group) => group.id === id)!);
          // The router checks access as a page opens, and this one stays open in a group it may not be for.
          void router.invalidate();
        }}
      >
        <Select.Trigger
          className={cn(
            BASE_CLASSNAME,
            classes.control,
            NAV_SURFACE_CLASSES[surface].hover,
            NAV_SURFACE_CLASSES[surface].ring,
            'min-w-0 flex-1 text-[14px] [&>svg]:opacity-100'
          )}
          data-testid="group-switcher"
        >
          <div className="flex flex-col items-start leading-tight">
            {label}
            <Select.Value
              placeholder={t({ en: 'Select a group', es: 'Seleccione un grupo', fr: 'Sélectionnez un groupe' })}
            />
          </div>
        </Select.Trigger>
        <Select.Content>
          <Select.Group>
            {groups.map((group) => (
              <Select.Item key={group.id} value={group.id}>
                {group.name}
              </Select.Item>
            ))}
          </Select.Group>
        </Select.Content>
      </Select>
      {currentGroup && isCurrentGroupStarrable && (
        <button
          aria-label={starToggleLabel}
          aria-pressed={isCurrentGroupStarred}
          className={cn('flex shrink-0 items-center justify-center rounded-md border px-2', classes.toggle)}
          data-testid="starred-group-toggle"
          title={starToggleLabel}
          type="button"
          onClick={() => setStarredGroupId(isCurrentGroupStarred ? null : currentGroup.id)}
        >
          <StarIcon className={cn('size-4', isCurrentGroupStarred && 'fill-current')} />
        </button>
      )}
    </div>
  );
};

/**
 * Whether the switcher will render anything. Call sites that draw chrome around it — a separator, a
 * padded container — need the same answer before laying that chrome out, otherwise they leave an
 * empty container behind for a user with no group to switch to.
 */
export function useIsGroupSwitcherVisible() {
  return useSwitchableGroups().length > 0;
}
