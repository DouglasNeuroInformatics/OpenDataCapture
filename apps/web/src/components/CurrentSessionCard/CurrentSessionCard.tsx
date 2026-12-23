import React from 'react';

import { toBasicISOString, toLowerCase } from '@douglasneuroinformatics/libjs';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import type { Subject } from '@opendatacapture/schemas/subject';
import {
  formatSubjectFullName,
  inferSubjectIdentificationMethod,
  isSubjectWithPersonalInfo,
  removeSubjectIdScope
} from '@opendatacapture/subject-utils';
import { AnimatePresence, motion } from 'motion/react';

import { useAppStore } from '@/store';
import { NAV_SURFACE_CLASSES } from '@/utils/nav-surface';
import type { NavSurface } from '@/utils/nav-surface';

type CurrentSessionCardProps = {
  /** Only the sidebar's card carries the id the tutorial points at, so the id stays unique. */
  id?: string;
  surface: NavSurface;
};

const SubjectInfo = ({ subject }: { subject: Subject }) => {
  const currentGroup = useAppStore((store) => store.currentGroup);
  const { t } = useTranslation();
  const fullName = formatSubjectFullName(subject);

  // An id that is not a custom id is a digest of 64 or 67 characters, shortened as the datahub shortens it.
  const formatSubjectId = (subjectId: string) => {
    return inferSubjectIdentificationMethod(subjectId) === 'CUSTOM_ID'
      ? removeSubjectIdScope(subjectId)
      : subjectId.slice(0, currentGroup?.settings.subjectIdDisplayLength ?? 9);
  };

  return (
    <div data-testid="current-session-info">
      <p>
        {fullName
          ? t({ en: '{}: {}', es: '{}: {}', fr: '{} : {}' }, { args: [t('core.fullName'), fullName] })
          : t({ en: 'ID: {}', es: 'ID: {}', fr: 'ID : {}' }, { args: [formatSubjectId(subject.id)] })}
      </p>
      {isSubjectWithPersonalInfo(subject) && (
        <React.Fragment>
          <p>
            {t(
              { en: '{}: {}', es: '{}: {}', fr: '{} : {}' },
              { args: [t('core.identificationData.dateOfBirth.label'), toBasicISOString(subject.dateOfBirth)] }
            )}{' '}
          </p>
          <p>
            {t(
              { en: '{}: {}', es: '{}: {}', fr: '{} : {}' },
              {
                args: [
                  t('core.identificationData.sex.label'),
                  t(`core.identificationData.sex.${toLowerCase(subject.sex)}`)
                ]
              }
            )}
          </p>
        </React.Fragment>
      )}
    </div>
  );
};

/** The subject of the session in progress, so the user can confirm who they are collecting data for. */
export const CurrentSessionCard = ({ id, surface }: CurrentSessionCardProps) => {
  const currentSession = useAppStore((store) => store.currentSession);
  const { t } = useTranslation();
  const classes = NAV_SURFACE_CLASSES[surface];

  return (
    <AnimatePresence>
      {currentSession && (
        <motion.div
          animate={{ opacity: 1 }}
          className={cn('my-2 rounded-md border p-2 text-sm tracking-tight', classes.panel, classes.text)}
          data-testid="current-session-card"
          exit={{ opacity: 0 }}
          id={id}
          initial={{ opacity: 0 }}
        >
          <h5 className="text-sm font-medium">{t('common.sessionInProgress')}</h5>
          <hr className={cn('my-1.5 h-px border-none', classes.divider)} />
          <SubjectInfo subject={currentSession.subject!} />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
