// Assignment creation has been moved to the dedicated remote assignment page (/session/remote-assignment).
// This page now only displays existing assignments and allows viewing/canceling them.

import React, { useMemo, useState } from 'react';

import { toBasicISOString } from '@douglasneuroinformatics/libjs';
import { Button, Heading, Input, Label, Sheet } from '@douglasneuroinformatics/libui/components';
import type { TanstackTable } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { CopyButton, useDialogFocus } from '@opendatacapture/react-core';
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
import { COPY_LINK_LABEL, getLinkLanguage } from '@/utils/assignment-link';
import { DEMO_SUBJECT_ID, demoAssignments } from '@/utils/walkthrough';

const AssignmentSlider: React.FC<{
  assignment: Assignment | null;
  isOpen: boolean;
  onCancel: (assignment: Assignment) => void;
  setIsOpen: (isOpen: boolean) => void;
}> = ({ assignment, isOpen, onCancel, setIsOpen }) => {
  const dialogFocus = useDialogFocus();
  const { t } = useTranslation();
  const instrument = useInstrument(assignment?.instrumentId ?? null);
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const instrumentLanguages = instrumentInfoQuery.data?.find(
    (i) => i.id === assignment?.instrumentId
  )?.supportedLanguages;

  return (
    <Sheet open={Boolean(isOpen && assignment && instrument)} onOpenChange={setIsOpen}>
      <Sheet.Content className="flex h-full flex-col" {...dialogFocus}>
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
            {/* Only an outstanding assignment can still be completed, so only it is worth emailing.
                Keyed per assignment: the sheet is reused across selections, and a template chosen
                for one assignment must not silently carry over to the next one opened. */}
            {assignment?.status === 'OUTSTANDING' && (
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
          <Button
            className="w-full text-sm"
            disabled={assignment?.status !== 'OUTSTANDING'}
            label={t('core.cancel')}
            variant="danger"
            onClick={() => onCancel(assignment!)}
          />
          <Button
            disabled
            className="w-full text-sm whitespace-nowrap"
            label={t('datahub.assignments.resendNotification')}
            variant="secondary"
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
  selectedId: null | string;
}> = ({ assignments, onSelection, selectedId }) => {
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
            {/* The button has no handler of its own: its click, from the keyboard too, bubbles to the row. */}
            <button className="cursor-pointer text-left" type="button">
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
        accessorKey: 'expiresAt',
        cell: (ctx) => toBasicISOString(ctx.getValue<Date>()),
        header: ({ column }) => <SortableHeader column={column} label={t('assignments.expiresAt')} />
      },
      {
        accessorKey: 'statusLabel',
        header: ({ column }) => <SortableHeader column={column} label={t('assignments.status')} />
      }
    ];
  }, [formatISODate, t]);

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

  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);

  const assignmentsQuery = useAssignmentsQuery({ params: { subjectId: params.subjectId } });
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const updateAssignmentMutation = useUpdateAssignment();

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
        <Heading variant="h4">{t('datahub.assignments.assignedInstruments')}</Heading>
      </div>
      <AssignmentsTable
        assignments={assignments}
        selectedId={selectedAssignment?.id ?? null}
        onSelection={(assignment) => {
          setSelectedAssignment(assignment);
          setIsEditSliderOpen(true);
        }}
      />
      <AssignmentSlider
        assignment={selectedAssignment}
        isOpen={isEditSliderOpen}
        setIsOpen={setIsEditSliderOpen}
        onCancel={({ id }) => {
          updateAssignmentMutation.mutate({ data: { status: 'CANCELED' }, params: { id } });
          setIsEditSliderOpen(false);
        }}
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
