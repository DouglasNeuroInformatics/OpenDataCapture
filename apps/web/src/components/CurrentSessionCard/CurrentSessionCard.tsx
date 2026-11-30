import { toBasicISOString, toLowerCase } from '@douglasneuroinformatics/libjs';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { isSubjectWithPersonalInfo, removeSubjectIdScope } from '@opendatacapture/subject-utils';
import { AnimatePresence, motion } from 'motion/react';

import { useAppStore } from '@/store';

/** The sidebar is always dark; the mobile drawer follows the theme. */
const SURFACE_CLASSES = {
  drawer: {
    card: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    rule: 'bg-slate-200 dark:bg-slate-700'
  },
  sidebar: {
    card: 'border-slate-700 bg-slate-800 text-slate-300',
    rule: 'bg-slate-700'
  }
};

type CurrentSessionCardProps = {
  /** Only the sidebar's card carries the id the tutorial points at, so the id stays unique. */
  id?: string;
  surface: keyof typeof SURFACE_CLASSES;
};

/** The subject of the session in progress, so the user can confirm who they are collecting data for. */
export const CurrentSessionCard = ({ id, surface }: CurrentSessionCardProps) => {
  const currentSession = useAppStore((store) => store.currentSession);
  const { t } = useTranslation();
  const classes = SURFACE_CLASSES[surface];

  return (
    <AnimatePresence>
      {currentSession && (
        <motion.div
          animate={{ opacity: 1 }}
          className={cn('my-2 rounded-md border p-2 text-sm tracking-tight', classes.card)}
          data-testid="current-session-card"
          exit={{ opacity: 0 }}
          id={id}
          initial={{ opacity: 0 }}
        >
          <h5 className="text-sm font-medium">{t('common.sessionInProgress')}</h5>
          <hr className={cn('my-1.5 h-px border-none', classes.rule)} />
          {isSubjectWithPersonalInfo(currentSession.subject!) ? (
            <div data-testid="current-session-info">
              <p>
                {t(
                  { en: '{}: {} {}', es: '{}: {} {}', fr: '{} : {} {}' },
                  {
                    args: [t('core.fullName'), currentSession.subject.firstName, currentSession.subject.lastName]
                  }
                )}
              </p>
              <p>
                {t(
                  { en: '{}: {}', es: '{}: {}', fr: '{} : {}' },
                  {
                    args: [
                      t('core.identificationData.dateOfBirth.label'),
                      toBasicISOString(currentSession.subject.dateOfBirth)
                    ]
                  }
                )}{' '}
              </p>
              <p>
                {t(
                  { en: '{}: {}', es: '{}: {}', fr: '{} : {}' },
                  {
                    args: [
                      t('core.identificationData.sex.label'),
                      t(`core.identificationData.sex.${toLowerCase(currentSession.subject.sex)}`)
                    ]
                  }
                )}
              </p>
            </div>
          ) : (
            <div data-testid="current-session-info">
              <p>
                {t(
                  { en: 'ID: {}', es: 'ID: {}', fr: 'ID : {}' },
                  { args: [removeSubjectIdScope(currentSession.subject!.id)] }
                )}
              </p>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
