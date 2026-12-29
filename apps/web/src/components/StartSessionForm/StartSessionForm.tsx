/* eslint-disable perfectionist/sort-objects -- the form renders fields in key order, so they must follow the order the user fills them in */

import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import { Form } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { FormTypes } from '@opendatacapture/runtime-core';
import type { TokenGroup } from '@opendatacapture/schemas/auth';
import { DEFAULT_GROUP_NAME } from '@opendatacapture/schemas/core';
import { $SessionType } from '@opendatacapture/schemas/session';
import type { $StartSessionData } from '@opendatacapture/schemas/session';
import type { Sex } from '@opendatacapture/schemas/subject';
import type { SubjectIdentificationSettings } from '@opendatacapture/schemas/subject-identification';
import { encodeScopedSubjectId, generateSubjectHash } from '@opendatacapture/subject-utils';
import type { Promisable } from 'type-fest';
import { z } from 'zod/v4';

import { useCustomIdentificationFields } from '@/hooks/useCustomIdentificationFields';
import type { CustomFieldsFormData } from '@/hooks/useCustomIdentificationFields';
import { useSubjectDemographicsLookup } from '@/hooks/useSubjectDemographicsLookup';
import { useSubjectIdentificationMethodOptions } from '@/hooks/useSubjectIdentificationMethodOptions';
import { getValueForLanguage } from '@/utils/language';

const MILLISECONDS_PER_YEAR = 31556952000;

const isNotInFuture = (date: Date) => date <= new Date();

type StartSessionFormValues = FormTypes.PartialData<StartSessionFormData>;

/** The details filled in for an existing subject, and the identity they belong to. */
type AutofilledDemographics = Pick<StartSessionFormValues, 'subjectDateOfBirth' | 'subjectSex'> & { identity: string };

type StartSessionFormData = CustomFieldsFormData & {
  sessionDate?: Date;
  sessionType: 'IN_PERSON' | 'RETROSPECTIVE';
  subjectDateOfBirth?: Date;
  subjectFirstName?: string;
  subjectId?: string;
  subjectLastName?: string;
  subjectSex?: Sex;
};

type StartSessionFormProps = {
  currentGroup: null | TokenGroup;
  customSubjectIds: string[];
  initialValues?: FormTypes.PartialNullableData<StartSessionFormData>;
  /** Called instead of `onSubmit` when the form is gone by the time its details are ready to be submitted. */
  onAbandon: () => void;
  /** Told that there is a draft from the first thing the user enters, and that there is none once the form is gone. */
  onDraftChange: (hasDraft: boolean) => void;
  onSubmit: (data: $StartSessionData) => Promisable<void>;
  readOnly: boolean;
  subjectIdentificationSettings: Pick<SubjectIdentificationSettings, 'customFields' | 'offeredMethods'>;
  username?: null | string;
};

export const StartSessionForm = ({
  currentGroup,
  customSubjectIds,
  subjectIdentificationSettings,
  username,
  initialValues,
  readOnly,
  onAbandon,
  onDraftChange,
  onSubmit
}: StartSessionFormProps) => {
  const { resolvedLanguage, t } = useTranslation();
  const lookupDemographics = useSubjectDemographicsLookup();
  const [autofilled, setAutofilled] = useState<AutofilledDemographics>({ identity: '' });
  const isMounted = useRef(true);
  const latestIdentity = useRef('');
  const untouchedValues = useRef<null | string>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const customFields = useCustomIdentificationFields(subjectIdentificationSettings.customFields);
  const { options: methodOptions } = useSubjectIdentificationMethodOptions(subjectIdentificationSettings);

  const scopeCustomId = (customId: string) => {
    return encodeScopedSubjectId(customId, { groupName: currentGroup?.name ?? DEFAULT_GROUP_NAME });
  };

  /**
   * What identifies the subject so far, if enough to look them up: empty for personal information,
   * an incomplete entry or a method switch, so either of the last two clears what was filled in.
   */
  const selectIdentity = (values: StartSessionFormValues) => {
    if (values.subjectIdentificationMethod === 'CUSTOM_ID') {
      return values.subjectId ? `CUSTOM_ID:${values.subjectId}` : '';
    } else if (
      values.subjectIdentificationMethod === 'CUSTOM_FIELDS' &&
      Object.keys(customFields.findErrors(values)).length === 0
    ) {
      return `CUSTOM_FIELDS:${JSON.stringify(customFields.orderValues(values))}`;
    }
    return '';
  };

  /** The stored id of a subject who may already exist, or null when there can be none yet. */
  const findExistingSubjectId = async (values: StartSessionFormValues) => {
    if (values.subjectIdentificationMethod === 'CUSTOM_FIELDS') {
      return customFields.deriveSubjectId(values);
    }
    // A custom id absent from the group's suggestions belongs to no subject, so it is not looked up.
    return values.subjectId && customSubjectIds.includes(values.subjectId) ? scopeCustomId(values.subjectId) : null;
  };

  const clearAutofilled = <T extends StartSessionFormValues>(values: T): T => ({
    ...values,
    subjectDateOfBirth: autofilled.subjectDateOfBirth ? undefined : values.subjectDateOfBirth,
    subjectSex: autofilled.subjectSex ? undefined : values.subjectSex
  });

  const autofillExistingSubject = async (
    values: StartSessionFormValues,
    setValues: Dispatch<SetStateAction<StartSessionFormValues>>
  ) => {
    const identity = selectIdentity(values);
    latestIdentity.current = identity;
    // At once, not when the lookup answers: until then they would describe the previous subject.
    setValues(clearAutofilled);
    setAutofilled({ identity });
    const subjectId = identity ? await findExistingSubjectId(values) : null;
    const demographics = subjectId ? await lookupDemographics(subjectId) : null;
    // A slower lookup for an identifier the user has since moved on from must not overwrite the newer one.
    if (latestIdentity.current !== identity) {
      return;
    }
    const next: AutofilledDemographics = {
      identity,
      subjectDateOfBirth: demographics?.dateOfBirth ?? undefined,
      subjectSex: demographics?.sex ?? undefined
    };
    setValues((current) => ({
      ...current,
      subjectDateOfBirth: next.subjectDateOfBirth ?? current.subjectDateOfBirth,
      subjectSex: next.subjectSex ?? current.subjectSex
    }));
    setAutofilled(next);
  };

  const handleValuesChange = async (
    values: StartSessionFormValues,
    setValues: Dispatch<SetStateAction<StartSessionFormValues>>
  ) => {
    const serializedValues = JSON.stringify(values);
    untouchedValues.current ??= serializedValues;
    if (serializedValues !== untouchedValues.current) {
      onDraftChange(true);
    }
    if (values.subjectIdentificationMethod === 'CUSTOM_FIELDS' && !('CUSTOM_FIELDS' in methodOptions)) {
      // An administrator has stopped offering them, and may have removed them, so there is nothing to
      // derive an id from and the user has to choose another method.
      setValues((current) => ({ ...current, subjectIdentificationMethod: undefined }));
      return;
    }
    if (selectIdentity(values) !== latestIdentity.current) {
      await autofillExistingSubject(values, setValues);
    }
  };

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      onDraftChange(false);
    };
  }, []);

  const form = (
    <Form
      preventResetValuesOnReset
      suspendWhileSubmitting
      className="mx-auto max-w-3xl"
      content={[
        {
          title: t('common.identificationMethod'),
          description: t('common.identificationMethodDesc'),
          fields: {
            subjectIdentificationMethod: {
              kind: 'string',
              label: t('common.method'),
              options: methodOptions,
              variant: 'select'
            }
          }
        },
        {
          title: t('common.subjectIdentification.title'),
          fields: {
            subjectId: {
              kind: 'dynamic',
              deps: ['subjectIdentificationMethod'],
              render({ subjectIdentificationMethod }) {
                return subjectIdentificationMethod === 'CUSTOM_ID'
                  ? {
                      kind: 'string',
                      label: t('common.identifier'),
                      variant: 'combobox',
                      allowCustomValue: true,
                      options: Object.fromEntries(customSubjectIds.map((id) => [id, id]))
                    }
                  : null;
              }
            },
            ...customFields.formFields,
            subjectFirstName: {
              kind: 'dynamic',
              deps: ['subjectIdentificationMethod'],
              render({ subjectIdentificationMethod }) {
                return subjectIdentificationMethod === 'PERSONAL_INFO'
                  ? {
                      description: t('common.subjectIdentification.firstName.description'),
                      kind: 'string',
                      label: t('common.subjectIdentification.firstName.label'),
                      variant: 'input'
                    }
                  : null;
              }
            },
            subjectLastName: {
              kind: 'dynamic',
              deps: ['subjectIdentificationMethod'],
              render({ subjectIdentificationMethod }) {
                return subjectIdentificationMethod === 'PERSONAL_INFO'
                  ? {
                      description: t('common.subjectIdentification.lastName.description'),
                      kind: 'string',
                      label: t('common.subjectIdentification.lastName.label'),
                      variant: 'input'
                    }
                  : null;
              }
            },
            subjectDateOfBirth: {
              disabled: autofilled.subjectDateOfBirth !== undefined,
              kind: 'date',
              label: t('core.identificationData.dateOfBirth.label')
            },
            subjectSex: {
              description: t('core.identificationData.sex.description'),
              disabled: autofilled.subjectSex !== undefined,
              kind: 'string',
              label: t('core.identificationData.sex.label'),
              options: {
                FEMALE: t('core.identificationData.sex.female'),
                MALE: t('core.identificationData.sex.male')
              },
              variant: 'select'
            }
          }
        },
        {
          title: t('session.additionalData.title'),
          fields: {
            sessionType: {
              kind: 'string',
              label: t('session.type.label'),
              variant: 'select',
              options: {
                RETROSPECTIVE: t('session.type.retrospective'),
                IN_PERSON: t('session.type.in-person')
              }
            },
            sessionDate: {
              kind: 'dynamic',
              deps: ['sessionType'],
              render({ sessionType }) {
                return sessionType === 'RETROSPECTIVE'
                  ? {
                      description: t('session.dateAssessed.description'),
                      kind: 'date',
                      label: t('session.dateAssessed.label'),
                      variant: 'datetime'
                    }
                  : null;
              }
            }
          }
        }
      ]}
      data-testid="start-session-form"
      initialValues={initialValues}
      readOnly={readOnly}
      submitBtnLabel={t('core.submit')}
      subscribe={{
        onChange: handleValuesChange,
        // The options too, since custom fields can stop being offered while the form is open.
        selector: (values) => JSON.stringify([values, Object.keys(methodOptions)])
      }}
      validationSchema={z
        .object({
          subjectFirstName: z.string().optional(),
          subjectLastName: z.string().optional(),
          subjectIdentificationMethod: z.enum(Object.keys(methodOptions)),
          // Every check on the identifier and the two dates lives in the refinement below: zod v4
          // omits an optional property that failed its own checks from the value it hands the
          // refinement, which then reads the field as missing and adds a contradictory required-field
          // error.
          subjectId: z.string().optional(),
          subjectDateOfBirth: z.date().optional(),
          subjectSex: z.enum(['MALE', 'FEMALE']).optional(),
          sessionType: $SessionType.exclude(['REMOTE']),
          sessionDate: z.date().optional(),
          ...customFields.shape
        })
        .superRefine((val, ctx) => {
          if (val.sessionType === 'RETROSPECTIVE') {
            if (!val.sessionDate) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: t('core.form.requiredField'),
                path: ['sessionDate']
              });
            } else if (!isNotInFuture(val.sessionDate)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: t('session.errors.assessmentMustBeInPast'),
                path: ['sessionDate']
              });
            }
          }
          if (val.subjectIdentificationMethod === 'CUSTOM_ID') {
            if (!val.subjectId) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: t('core.form.requiredField'),
                path: ['subjectId']
              });
            } else if (val.subjectId.includes('$')) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: t({
                  en: 'Illegal character: $',
                  es: 'Carácter no permitido: $',
                  fr: 'Caractère non autorisé : $'
                }),
                path: ['subjectId']
              });
            } else if (currentGroup?.settings.idValidationRegex) {
              try {
                const regex = new RegExp(currentGroup?.settings.idValidationRegex);
                if (!regex.test(val.subjectId)) {
                  ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message:
                      getValueForLanguage(
                        currentGroup.settings.idValidationRegexErrorMessage ?? {},
                        resolvedLanguage
                      ) ??
                      t({
                        en: `Must match regular expression: ${regex.source}`,
                        es: `Debe coincidir con la expresión regular: ${regex.source}`,
                        fr: `Doit correspondre à l'expression régulière : ${regex.source}`
                      }),
                    path: ['subjectId']
                  });
                }
              } catch (err) {
                // this should be checked already on the backend
                console.error(err);
              }
            }
          } else if (val.subjectIdentificationMethod === 'CUSTOM_FIELDS') {
            for (const [key, message] of Object.entries(customFields.findErrors(val))) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [key] });
            }
          } else {
            const requiredKeys = ['subjectFirstName', 'subjectLastName', 'subjectSex', 'subjectDateOfBirth'] as const;
            for (const key of requiredKeys) {
              if (!val[key]) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: t('core.form.requiredField'),
                  path: [key]
                });
              }
            }
          }
          const minimumAge = currentGroup?.settings.minimumAge;
          const minDateOfBirth = minimumAge ? new Date(Date.now() - minimumAge * MILLISECONDS_PER_YEAR) : undefined;
          if (val.subjectDateOfBirth && !isNotInFuture(val.subjectDateOfBirth)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t({
                en: 'Date of birth must be in the past',
                es: 'La fecha de nacimiento debe estar en el pasado',
                fr: 'La date de naissance doit être dans le passé'
              }),
              path: ['subjectDateOfBirth']
            });
          } else if (val.subjectDateOfBirth && minDateOfBirth && val.subjectDateOfBirth > minDateOfBirth) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t({
                en: `Subject must be ${minimumAge} or older`,
                es: `El sujeto debe tener ${minimumAge} años o más`,
                fr: `Le sujet doit avoir au moins ${minimumAge} ans`
              }),
              path: ['subjectDateOfBirth']
            });
          }
        })}
      onSubmit={async (values) => {
        const { sessionType, sessionDate, subjectFirstName, subjectLastName, subjectDateOfBirth, subjectSex } =
          // The details of the previous subject are cleared in a render after the one that changes the
          // identifier, so a submission must not depend on it having happened.
          selectIdentity(values) === autofilled.identity ? values : clearAutofilled(values);
        let { subjectId } = values;
        let customFieldsRevision: string | undefined;
        if (values.subjectIdentificationMethod === 'CUSTOM_FIELDS') {
          subjectId = await customFields.deriveSubjectId(values);
          customFieldsRevision = subjectIdentificationSettings.customFields?.revision;
        } else if (!subjectId) {
          subjectId = await generateSubjectHash({
            firstName: subjectFirstName!,
            lastName: subjectLastName!,
            dateOfBirth: subjectDateOfBirth!,
            sex: subjectSex!
          });
        } else {
          subjectId = scopeCustomId(subjectId);
        }
        // Deriving an id takes a moment, in which the user may have left and be starting another session.
        if (!isMounted.current) {
          onAbandon();
          return;
        }
        setIsSubmitting(true);
        try {
          await onSubmit({
            customFieldsRevision,
            // Only a retrospective session has a date of its own; an in-person one starts now.
            date: sessionDate ?? new Date(),
            groupId: currentGroup?.id ?? null,
            username: username ?? null,
            type: sessionType,
            subjectData: {
              id: subjectId,
              firstName: subjectFirstName,
              lastName: subjectLastName,
              dateOfBirth: subjectDateOfBirth,
              sex: subjectSex
            }
          });
        } finally {
          setIsSubmitting(false);
        }
      }}
    />
  );

  // Some fields keep what is typed to themselves until they are left, so their values report a draft too late.
  return (
    <div onInput={() => onDraftChange(true)}>
      {readOnly && !isSubmitting && (
        <p className="text-muted-foreground mb-6 text-center text-sm" role="status">
          {t({
            en: 'A session you asked for is still being started. Please wait.',
            es: 'Una sesión que solicitó todavía se está iniciando. Espere, por favor.',
            fr: 'Une session que vous avez demandée est encore en cours de démarrage. Veuillez patienter.'
          })}
        </p>
      )}
      {form}
    </div>
  );
};

export type { StartSessionFormData };
