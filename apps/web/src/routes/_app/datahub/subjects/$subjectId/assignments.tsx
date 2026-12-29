// Assignment creation has been moved to the dedicated remote assignment page (/session/remote-assignment).
// This page now only displays existing assignments and allows viewing/canceling them.

import React, { useMemo, useRef, useState } from 'react';

import { Button, Dialog, Heading, Input, Label, Sheet } from '@douglasneuroinformatics/libui/components';
import type { TanstackTable } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CopyButton, useDialogFocus } from '@opendatacapture/react-core';
import { isAssignmentOpen } from '@opendatacapture/schemas/assignment';
import type { Assignment, AssignmentStatus } from '@opendatacapture/schemas/assignment';
import { createFileRoute, redirect } from '@tanstack/react-router';

import { AssignmentEmailForm } from '@/components/AssignmentEmailForm';
import { DataTable } from '@/components/DataTable';
import { QRCode } from '@/components/QRCode';
import { SortableHeader } from '@/components/SortableHeader';
import { config } from '@/config';
import { useAssignmentsQuery } from '@/hooks/useAssignmentsQuery';
import { useCurrentGroupDetails } from '@/hooks/useCurrentGroupDetails';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { useInstrument } from '@/hooks/useInstrument';
import { useInstrumentInfoQuery } from '@/hooks/useInstrumentInfoQuery';
import { useUpdateAssignment } from '@/hooks/useUpdateAssignment';
import { useAppStore } from '@/store';
import { selectRemotelyAssignableInstruments } from '@/utils/administrable-instruments';
import { getExpiryDay } from '@/utils/assignment-expiry';
import { COPY_LINK_LABEL, getLinkLanguage } from '@/utils/assignment-link';
import { DEMO_SUBJECT_ID, demoAssignments } from '@/utils/walkthrough';

const AssignmentSlider: React.FC<{
  assignment: Assignment | null;
  getReturnFocusTarget: () => HTMLElement | null;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
}> = ({ assignment, getReturnFocusTarget, isOpen, setIsOpen }) => {
  const dialogFocus = useDialogFocus();
  const { t } = useTranslation();
  const [isConfirmCancelOpen, setIsConfirmCancelOpen] = useState(false);
  const updateAssignmentMutation = useUpdateAssignment();
  const instrument = useInstrument(assignment?.instrumentId ?? null);
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const instrumentLanguages = instrumentInfoQuery.data?.find(
    (i) => i.id === assignment?.instrumentId
  )?.supportedLanguages;

  const handleCancel = () => {
    updateAssignmentMutation.mutate(
      { data: { status: 'CANCELED' }, params: { id: assignment!.id } },
      {
        onSuccess() {
          setIsConfirmCancelOpen(false);
          setIsOpen(false);
        }
      }
    );
  };

  return (
    <Sheet open={Boolean(isOpen && assignment && instrument)} onOpenChange={setIsOpen}>
      <Sheet.Content
        className="flex h-full flex-col"
        {...dialogFocus}
        onCloseAutoFocus={(event) => {
          // Not to the button that had the focus, which is gone once a refresh has moved its assignment to another row.
          event.preventDefault();
          getReturnFocusTarget()?.focus();
        }}
      >
        <Sheet.Header>
          <Sheet.Title>{instrument?.details.title}</Sheet.Title>
          <Sheet.Description>{t('datahub.assignments.assignmentSliderDesc')}</Sheet.Description>
        </Sheet.Header>
        <Sheet.Body className="grow">
          <div className="flex flex-col gap-3">
            <Label asChild>
              <a className="hover:underline" href={assignment?.url} rel="noreferrer" target="_blank">
                {t('datahub.assignments.link')}
              </a>
            </Label>
            <div className="flex gap-2">
              <Input readOnly className="h-9" id="link" value={assignment?.url} />
              <CopyButton label={COPY_LINK_LABEL} size="sm" text={assignment?.url ?? ''} variant="outline" />
            </div>
            <QRCode url={assignment?.url ?? 'javascript:void(0)'} />
            {/* Only an open assignment can still be completed, so the API emails the link of no other.
                Keyed per assignment: the sheet is reused across selections, and a template chosen
                for one assignment must not silently carry over to the next one opened. */}
            {assignment && isAssignmentOpen(assignment) && (
              <AssignmentEmailForm
                assignment={assignment}
                initialLanguage={getLinkLanguage(assignment.url)}
                instrumentLanguages={instrumentLanguages}
                key={assignment.id}
              />
            )}
          </div>
        </Sheet.Body>
        <Sheet.Footer>
          <Dialog
            open={isConfirmCancelOpen}
            onOpenChange={(isOpen) => {
              if (!updateAssignmentMutation.isPending) {
                setIsConfirmCancelOpen(isOpen);
              }
            }}
          >
            <Dialog.Trigger asChild>
              <Button
                className="w-full text-sm"
                data-testid="cancel-assignment"
                disabled={assignment?.status !== 'OUTSTANDING'}
                label={t('datahub.assignments.cancelAssignment')}
                variant="danger"
              />
            </Dialog.Trigger>
            <Dialog.Content>
              <Dialog.Header>
                <Dialog.Title>{t('datahub.assignments.cancelAssignment')}</Dialog.Title>
                <Dialog.Description>
                  {t({
                    en: 'The link will stop working, and the subject will no longer be able to complete this assignment. This cannot be undone.',
                    es: 'El enlace dejará de funcionar y el sujeto ya no podrá completar esta tarea. Esta acción no se puede deshacer.',
                    fr: 'Le lien cessera de fonctionner et le sujet ne pourra plus compléter cette tâche. Cette action est irréversible.'
                  })}
                </Dialog.Description>
              </Dialog.Header>
              <Dialog.Footer>
                <Button
                  disabled={updateAssignmentMutation.isPending}
                  label={t({ en: 'Keep Assignment', es: 'Conservar la tarea', fr: 'Conserver la tâche' })}
                  variant="outline"
                  onClick={() => setIsConfirmCancelOpen(false)}
                />
                <Button
                  data-testid="confirm-cancel-assignment"
                  disabled={updateAssignmentMutation.isPending}
                  label={t('datahub.assignments.cancelAssignment')}
                  variant="danger"
                  onClick={handleCancel}
                />
              </Dialog.Footer>
            </Dialog.Content>
          </Dialog>
          <Button
            className="w-full text-sm"
            label={t('core.close')}
            variant="secondary"
            onClick={() => setIsOpen(false)}
          />
        </Sheet.Footer>
      </Sheet.Content>
    </Sheet>
  );
};

type AssignmentRow = Assignment & { instrumentTitle: string; isSelected: boolean; statusLabel: string };

const AssignmentsTable: React.FC<{
  assignments: Assignment[];
  onSelection: (assignment: Assignment) => void;
  /** Follows the selected assignment when it changes rows, and is empty while it is not on the page shown. */
  selectedButtonRef: React.RefObject<HTMLButtonElement | null>;
  selectedId: null | string;
}> = ({ assignments, onSelection, selectedButtonRef, selectedId }) => {
  const { subjectId } = Route.useParams();
  const { t } = useTranslation('datahub');
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const { formatISODate } = useDateFormatters();
  const instruments = new Map((instrumentInfoQuery.data ?? []).map((instrument) => [instrument.id, instrument]));

  const formatStatus = (status: AssignmentStatus) => {
    switch (status) {
      case 'CANCELED':
        return t('assignments.statusOptions.canceled');
      case 'COMPLETE':
        return t('assignments.statusOptions.complete');
      case 'EXPIRED':
        return t('assignments.statusOptions.expired');
      case 'OUTSTANDING':
        return t('assignments.statusOptions.outstanding');
    }
  };

  // Tanstack caches a column's value on the row object, so a value that depends on a separately
  // loaded query has to be in the row, or the sort would keep what it read before the query settled.
  const rows = assignments.map((assignment) => ({
    ...assignment,
    instrumentTitle: instruments.get(assignment.instrumentId)?.details.title ?? assignment.instrumentId,
    isSelected: selectedId === assignment.id,
    statusLabel: formatStatus(assignment.status)
  }));

  // The table remounts the cells of a column whose `cell` is a new function, and a remounted button loses
  // the focus it has, so neither a refetch nor a selection may rebuild the columns.
  const columns = useMemo<TanstackTable.ColumnDef<AssignmentRow>[]>(() => {
    return [
      {
        accessorKey: 'instrumentTitle',
        cell: (ctx) => (
          <span className="flex items-center">
            {/* The button has no handler of its own: its click, from the keyboard too, bubbles to the row. Keyed by
                assignment, since the table reuses a row for whichever assignment a refresh puts there, and the focus
                must not go with it. */}
            <button
              className="cursor-pointer text-left"
              key={ctx.row.original.id}
              ref={ctx.row.original.isSelected ? selectedButtonRef : undefined}
              type="button"
            >
              {ctx.getValue<string>()}
            </button>
            <span
              className="hidden"
              data-row-selected={ctx.row.original.isSelected ? 'true' : 'false'}
              data-testid="assignment-row-selection"
            />
          </span>
        ),
        header: ({ column }) => <SortableHeader column={column} label={t('assignments.title')} />
      },
      {
        accessorKey: 'createdAt',
        cell: (ctx) => formatISODate(ctx.getValue<Date>()),
        header: ({ column }) => <SortableHeader column={column} label={t('assignments.assignedAt')} />
      },
      {
        accessorFn: getExpiryDay,
        header: ({ column }) => <SortableHeader column={column} label={t('assignments.expiresAt')} />,
        id: 'expiresAt',
        sortDescFirst: true
      },
      {
        accessorKey: 'statusLabel',
        header: ({ column }) => <SortableHeader column={column} label={t('assignments.status')} />
      }
    ];
  }, [formatISODate, selectedButtonRef, t]);

  return (
    <DataTable
      disableSearch
      columns={columns}
      data={rows}
      tableName={`subject-assignments-${subjectId}`}
      onRowClick={onSelection}
    />
  );
};

const RouteComponent = () => {
  const params = Route.useParams();
  const activeWalkthrough = useAppStore((store) => store.activeWalkthrough);
  // The whole group, not the token's copy, which carries no instruments: the examples are built on
  // the instruments this group can assign, and none are shown while that group is still loading.
  const currentGroupDetails = useCurrentGroupDetails();
  const { t } = useTranslation();
  const [isEditSliderOpen, setIsEditSliderOpen] = useState(false);
  const headingRef = useRef<HTMLDivElement>(null);
  const selectedButtonRef = useRef<HTMLButtonElement>(null);

  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);

  const assignmentsQuery = useAssignmentsQuery({ params: { subjectId: params.subjectId } });
  const instrumentInfoQuery = useInstrumentInfoQuery();

  // The remote assignment tutorial describes these rows for the invented subject it borrows, which
  // has none: rather than talk about rows over an empty table, it is shown examples built from this
  // instance's own instruments. Only that subject's page shows them, and only while that tutorial is
  // running, so no real subject is ever given assignments it does not have.
  const subjectAssignments = assignmentsQuery.data ?? [];
  const assignments =
    subjectAssignments.length === 0 && activeWalkthrough === 'REMOTE_ASSIGNMENT' && params.subjectId === DEMO_SUBJECT_ID
      ? demoAssignments(selectRemotelyAssignableInstruments(instrumentInfoQuery.data, currentGroupDetails) ?? [])
      : subjectAssignments;

  return (
    <div>
      <div className="mb-5 flex flex-col items-center justify-start gap-2 md:justify-between lg:flex-row">
        <div ref={headingRef} tabIndex={-1}>
          <Heading variant="h4">{t('datahub.assignments.assignedInstruments')}</Heading>
        </div>
      </div>
      <AssignmentsTable
        assignments={assignments}
        selectedButtonRef={selectedButtonRef}
        selectedId={selectedAssignment?.id ?? null}
        onSelection={(assignment) => {
          setSelectedAssignment(assignment);
          setIsEditSliderOpen(true);
        }}
      />
      <AssignmentSlider
        assignment={selectedAssignment}
        getReturnFocusTarget={() => selectedButtonRef.current ?? headingRef.current}
        isOpen={isEditSliderOpen}
        setIsOpen={setIsEditSliderOpen}
      />
    </div>
  );
};

export const Route = createFileRoute('/_app/datahub/subjects/$subjectId/assignments')({
  beforeLoad: ({ params }) => {
    if (!config.setup.isGatewayEnabled) {
      throw redirect({ params, to: '/datahub/subjects/$subjectId/table' });
    }
  },
  component: RouteComponent
});
