import React, { Suspense, useState } from 'react';

import { Dialog, Heading, Spinner, StatisticCard } from '@douglasneuroinformatics/libui/components';
import { useTheme, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Theme } from '@douglasneuroinformatics/libui/hooks';
import { cn } from '@douglasneuroinformatics/libui/utils';
import { ClipboardDocumentIcon, DocumentTextIcon, UserIcon, UsersIcon } from '@heroicons/react/24/solid';
import type { InstrumentKind } from '@opendatacapture/runtime-core';
import type { AppSubjectName, Language } from '@opendatacapture/schemas/core';
import type { Summary, SummaryTrendWindow } from '@opendatacapture/schemas/summary';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { DataTable } from '@/components/DataTable';
import { InstrumentKindCell } from '@/components/InstrumentKindCell';
import { PageHeader } from '@/components/PageHeader';
import { SortableHeader } from '@/components/SortableHeader';
import { TrendWindowSelect } from '@/components/TrendWindowSelect';
import { TruncatedCell } from '@/components/TruncatedCell';
import { useCurrentGroupDetails } from '@/hooks/useCurrentGroupDetails';
import { useDateFormatters } from '@/hooks/useDateFormatters';
import { useInstrumentInfoQuery } from '@/hooks/useInstrumentInfoQuery';
import { useInstrumentRecordSummaryQuery } from '@/hooks/useInstrumentRecordSummaryQuery';
import { summaryQueryOptions, useSummaryQuery } from '@/hooks/useSummaryQuery';
import { useUsersQuery } from '@/hooks/useUsersQuery';
import { useAppStore } from '@/store';
import { canStartSession, requireGroupAccess } from '@/utils/group-access';

// A dialog's table is shown as plain text: libui's frame, row and cell borders are removed, and the
// column headers are set larger and bold to stand apart from the rows without them.
const TEXT_ONLY_TABLE = cn(
  '[&_[data-testid=data-table]>.border]:border-0 [&_[data-testid=data-table]>.border_*]:border-0',
  '[&_[data-testid=data-table]>.border>div]:text-base',
  '[&_[data-testid=data-table-head]]:text-lg [&_[data-testid=data-table-head]]:font-bold'
);

// Two cards share a row on a phone, where there is no room for the icon beside the count.
const STATISTIC_CARD_CLASSNAME = 'h-full p-3 text-sm sm:p-4 sm:text-base';

const CHART_CARD_ACCENTS = {
  amber: {
    card: 'hover:border-amber-300/60 dark:hover:border-amber-600/60',
    icon: 'from-amber-500/20 to-orange-600/20 group-hover:from-amber-500/30 group-hover:to-orange-600/30'
  },
  blue: {
    card: 'hover:border-blue-300/60 dark:hover:border-blue-600/60',
    icon: 'from-blue-500/20 to-indigo-600/20 group-hover:from-blue-500/30 group-hover:to-indigo-600/30'
  }
};

type ChartCardProps = {
  accent: keyof typeof CHART_CARD_ACCENTS;
  children: React.ReactNode;
  'data-testid': string;
  icon: React.ReactNode;
  subtitle: string;
  title: string;
  windowSelect: React.ReactNode;
};

/**
 * A trend chart below its title and time window. The card spans two rows of the dashboard's grid and
 * takes them as its own, so cards side by side keep their plots level however their titles wrap. It
 * lays itself out by its own width rather than the viewport's, which the sidebar and the column count
 * both cut into.
 */
const ChartCard = ({
  accent,
  children,
  'data-testid': testId,
  icon,
  subtitle,
  title,
  windowSelect
}: ChartCardProps) => (
  <div
    className={cn(
      'group row-span-2 grid grid-rows-subgrid gap-0 rounded-2xl border border-slate-200/60 bg-white/90 shadow-xl backdrop-blur-sm transition-all duration-300 hover:shadow-2xl dark:border-slate-700/60 dark:bg-slate-800/90',
      CHART_CARD_ACCENTS[accent].card
    )}
    data-testid={testId}
  >
    {/* Each row is its own query container: containment on the card itself would stop it being a subgrid. */}
    <div className="@container">
      <div className="flex h-full flex-col gap-3 p-4 pb-2 @sm:flex-row @sm:items-center @sm:gap-4 @md:p-6 @md:pb-3">
        <div
          className={cn(
            'hidden shrink-0 rounded-xl bg-linear-to-br p-3 transition-all duration-300 @md:block',
            CHART_CARD_ACCENTS[accent].icon
          )}
        >
          {icon}
        </div>
        <div className="min-w-0 grow">
          <Heading className="text-slate-800 dark:text-slate-200" variant="h4">
            {title}
          </Heading>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
        </div>
        <div className="shrink-0">{windowSelect}</div>
      </div>
    </div>
    <div className="@container">
      <div className="px-2 pb-4 @md:px-6 @md:pb-6">{children}</div>
    </div>
  </div>
);

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** A chart axis label: day and month within a year, month and year for a trend reaching further back. */
const formatTrendTick = (
  timestamp: number,
  trend: Summary['trends']['records'],
  { language, timeZone }: { language: Language; timeZone: string | undefined }
) => {
  const spansYears = trend[0]!.timestamp - trend.at(-1)!.timestamp > ONE_YEAR_MS;
  return new Date(timestamp).toLocaleDateString(
    language,
    spansYears ? { month: 'short', timeZone, year: 'numeric' } : { day: 'numeric', month: 'short', timeZone }
  );
};

type RecordCountTableProps = {
  groupId: string | undefined;
  instruments: { id: string; title: string }[];
  toInstrumentKey: (instrumentId: string) => string;
};

/** Its counts are requested when it mounts, so the page renders it only inside the open dialog. */
const RecordCountTable = ({ groupId, instruments, toInstrumentKey }: RecordCountTableProps) => {
  const { t } = useTranslation();
  const summaryQuery = useInstrumentRecordSummaryQuery({ params: { groupId } });

  const recordCounts = new Map<string, number>();
  for (const { instrumentId, recordCount } of summaryQuery.data) {
    const key = toInstrumentKey(instrumentId);
    recordCounts.set(key, (recordCounts.get(key) ?? 0) + recordCount);
  }

  return (
    <div className={TEXT_ONLY_TABLE}>
      <DataTable
        columns={[
          {
            accessorKey: 'title',
            cell: ({ getValue }) => <TruncatedCell title={getValue<string>()} value={getValue<string>()} />,
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Title', es: 'Título', fr: 'Titre' })} />
            ),
            id: 'instrumentTitle'
          },
          {
            accessorKey: 'count',
            header: ({ column }) => (
              <SortableHeader column={column} label={t({ en: 'Number', es: 'Número', fr: 'Nombre' })} />
            ),
            id: 'count',
            // The longest translated header in this table's large bold type, plus the sort icon.
            size: 140
          }
        ]}
        data={instruments.map(({ id, title }) => ({ count: recordCounts.get(toInstrumentKey(id)) ?? 0, id, title }))}
        initialState={{ columnPinning: { right: ['count'] }, sorting: [{ desc: true, id: 'count' }] }}
        tableName="dashboard-record-counts"
      />
    </div>
  );
};

const RouteComponent = () => {
  const { timeZone } = useDateFormatters();
  const currentGroup = useAppStore((store) => store.currentGroup);
  const currentGroupDetails = useCurrentGroupDetails();
  const { resolvedLanguage, t } = useTranslation();
  const [theme] = useTheme();
  const [recordTrendWindow, setRecordTrendWindow] = useState<SummaryTrendWindow>('default');
  const [subjectTrendWindow, setSubjectTrendWindow] = useState<SummaryTrendWindow>('default');
  const summaryQuery = useSummaryQuery({
    params: { groupId: currentGroup?.id, recordTrendWindow, subjectTrendWindow }
  });
  const navigate = useNavigate();
  const [isInstrumentModalOpen, setIsInstrumentModalOpen] = useState(false);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const instrumentInfoQuery = useInstrumentInfoQuery();
  const allEditionsQuery = useInstrumentInfoQuery({ params: { allEditions: true } });
  const userInfoQuery = useUsersQuery({
    params: {
      groupId: currentGroup?.id
    }
  });

  // No list while the current group loads: taking it for no group would list every instrument.
  const instrumentData =
    currentGroupDetails === null
      ? instrumentInfoQuery.data
      : currentGroupDetails &&
        instrumentInfoQuery.data?.filter((instrument) => {
          return currentGroupDetails.accessibleInstrumentIds.includes(instrument.id);
        });

  const instrumentInfo = instrumentData?.map((instrument) => {
    return {
      id: instrument.id,
      kind: instrument.kind,
      title: instrument.details.title
    };
  });

  // A record keeps the id of the edition it was collected with, so records are counted under the
  // instrument's name to include every edition in the row for its latest one.
  const instrumentKeyById = new Map(
    allEditionsQuery.data?.map((instrument) => {
      return [instrument.id, instrument.kind === 'SERIES' ? instrument.id : instrument.internal.name];
    })
  );
  const instrumentKey = (instrumentId: string) => instrumentKeyById.get(instrumentId) ?? instrumentId;

  const chartColors = {
    records: {
      fill: theme === 'dark' ? 'rgba(59, 130, 246, 0.1)' : 'rgba(37, 99, 235, 0.1)',
      gradient: theme === 'dark' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(37, 99, 235, 0.2)',
      stroke: theme === 'dark' ? '#3b82f6' : '#2563eb' // blue-500/blue-600
    },
    sessions: {
      fill: theme === 'dark' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(5, 150, 105, 0.1)',
      gradient: theme === 'dark' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(5, 150, 105, 0.2)',
      stroke: theme === 'dark' ? '#10b981' : '#059669' // emerald-500/emerald-600
    },
    subjects: {
      fill: theme === 'dark' ? 'rgba(245, 158, 11, 0.1)' : 'rgba(217, 119, 6, 0.1)',
      gradient: theme === 'dark' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(217, 119, 6, 0.2)',
      stroke: theme === 'dark' ? '#f59e0b' : '#d97706' // amber-500/amber-600
    }
  };

  const strokeColors: { [K in Theme]: string } = {
    dark: '#cbd5e1', // slate-300
    light: '#475569' // slate-600
  };

  const formatTooltipDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString(resolvedLanguage, {
      day: 'numeric',
      month: 'long',
      timeZone,
      year: 'numeric'
    });
  };

  const tooltipStyles: { [K in Theme]: React.CSSProperties } = {
    dark: {
      backgroundColor: '#1e293b', // slate-800
      border: '1px solid',
      borderColor: '#475569', // slate-600
      borderRadius: '8px',
      boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.3)',
      padding: '12px'
    },
    light: {
      backgroundColor: '#ffffff',
      border: '1px solid',
      borderColor: '#e2e8f0', // slate-200
      borderRadius: '8px',
      boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
      padding: '12px'
    }
  };

  // Merge records and sessions data for combined chart
  const combinedTrendsData =
    summaryQuery.data?.trends.records
      .map((record, index) => ({
        records: record.value,
        sessions: summaryQuery.data?.trends.sessions[index]?.value ?? 0,
        timestamp: record.timestamp
      }))
      .reverse() ?? [];

  const recordsLabel = t({ en: 'Records', es: 'Registros', fr: 'Enregistrements' });
  const sessionsLabel = t({ en: 'Sessions', es: 'Sesiones', fr: 'Sessions' });

  let welcome: string;
  if (currentGroup?.type === 'CLINICAL') {
    welcome = t({
      en: 'Overview of Your Clinic',
      es: 'Resumen de su clínica',
      fr: "Vue d'ensemble de votre clinique"
    });
  } else if (currentGroup?.type === 'RESEARCH') {
    welcome = t({
      en: 'Overview of Your Research Group',
      es: 'Resumen de su grupo de investigación',
      fr: "Vue d'ensemble de votre groupe de recherche"
    });
  } else {
    welcome = t({
      en: 'Summary of Application State',
      es: 'Resumen del estado de la aplicación',
      fr: "Résumé de l'état de l'application"
    });
  }

  // should never happen, as data is ensured in loader, but avoid crashing the app if someone changes this
  if (!summaryQuery.data) {
    return null;
  }

  return (
    <div className="flex grow flex-col">
      <PageHeader className="text-center">
        <Heading variant="h2">
          {t({
            en: 'Dashboard',
            es: 'Panel de control',
            fr: 'Tableau de bord'
          })}
        </Heading>
      </PageHeader>
      {/* The layout's container sets the side gutter, as on every other page, so the section adds none. */}
      <section className="flex grow flex-col gap-6 pb-6 md:gap-8 md:py-6">
        <div data-testid="dashboard-welcome-heading">
          <Heading variant="h3">{welcome}</Heading>
        </div>
        <div className="body-font" data-testid="dashboard-statistics">
          <div className="grid grid-cols-2 gap-3 text-center sm:gap-6 xl:grid-cols-4">
            <div
              className="group flex transform transition-all duration-300 hover:scale-105"
              data-testid="statistic-users"
            >
              <Dialog open={isUserModalOpen} onOpenChange={setIsUserModalOpen}>
                <Dialog.Trigger className="grow">
                  <StatisticCard
                    className={STATISTIC_CARD_CLASSNAME}
                    icon={
                      <UsersIcon className="hidden h-12 w-12 text-blue-600 transition-transform duration-300 group-hover:scale-110 sm:block dark:text-blue-400" />
                    }
                    label={t({
                      en: 'Total Users',
                      es: 'Total de usuarios',
                      fr: "Nombre d'utilisateurs"
                    })}
                    value={summaryQuery.data.counts.users}
                  />
                </Dialog.Trigger>
                <Dialog.Content data-spotlight-type="users-Modal-modal" data-testid="dashboard-users-Modal-dialog">
                  <Dialog.Header>
                    <Dialog.Title>
                      {t({
                        en: 'Users',
                        es: 'Usuarios',
                        fr: 'Utilisateurs'
                      })}
                    </Dialog.Title>
                  </Dialog.Header>
                  {userInfoQuery.isLoading && <Spinner />}
                  {userInfoQuery.isError && (
                    <p>
                      {t({
                        en: 'The users could not be loaded.',
                        es: 'No se pudieron cargar los usuarios.',
                        fr: 'Impossible de charger les utilisateurs.'
                      })}
                    </p>
                  )}
                  {userInfoQuery.data && (
                    <div className={TEXT_ONLY_TABLE}>
                      <DataTable
                        columns={[
                          {
                            accessorKey: 'username',
                            cell: ({ getValue }) => (
                              <TruncatedCell title={getValue<string>()} value={getValue<string>()} />
                            ),
                            header: ({ column }) => (
                              <SortableHeader
                                column={column}
                                label={t({ en: 'Username', es: 'Nombre de usuario', fr: "Nom d'utilisateur" })}
                              />
                            ),
                            id: 'username'
                          }
                        ]}
                        data={userInfoQuery.data}
                        tableName="dashboard-users"
                      />
                    </div>
                  )}
                </Dialog.Content>
              </Dialog>
            </div>
            <button
              className="group flex transform transition-all duration-300 hover:scale-105"
              data-testid="statistic-subjects"
              type="button"
              onClick={() => {
                void navigate({
                  to: '/datahub/subjects'
                });
              }}
            >
              <StatisticCard
                className={cn('grow', STATISTIC_CARD_CLASSNAME)}
                icon={
                  <UserIcon className="hidden h-12 w-12 text-emerald-600 transition-transform duration-300 group-hover:scale-110 sm:block dark:text-emerald-400" />
                }
                label={t({
                  en: 'Total Subjects',
                  es: 'Total de sujetos',
                  fr: 'Nombre total de sujets'
                })}
                value={summaryQuery.data.counts.subjects}
              />
            </button>
            <div
              className="group flex transform transition-all duration-300 hover:scale-105"
              data-testid="statistic-instruments"
            >
              <Dialog open={isInstrumentModalOpen} onOpenChange={setIsInstrumentModalOpen}>
                <Dialog.Trigger className="grow">
                  <StatisticCard
                    className={STATISTIC_CARD_CLASSNAME}
                    icon={
                      <ClipboardDocumentIcon className="hidden h-12 w-12 text-amber-600 transition-transform duration-300 group-hover:scale-110 sm:block dark:text-amber-400" />
                    }
                    label={t({
                      en: 'Total Instruments',
                      es: 'Total de instrumentos',
                      fr: "Nombre d'instruments"
                    })}
                    value={summaryQuery.data.counts.instruments}
                  />
                </Dialog.Trigger>
                <Dialog.Content
                  data-spotlight-type="instruments-Modal-modal"
                  data-testid="dashboard-instruments-Modal-dialog"
                >
                  <Dialog.Header>
                    <Dialog.Title>
                      {t({
                        en: 'Available Instruments',
                        es: 'Instrumentos disponibles',
                        fr: 'Instruments disponibles'
                      })}
                    </Dialog.Title>
                  </Dialog.Header>
                  {instrumentInfo ? (
                    <div className={TEXT_ONLY_TABLE}>
                      <DataTable
                        columns={[
                          {
                            accessorKey: 'title',
                            cell: ({ getValue }) => (
                              <TruncatedCell title={getValue<string>()} value={getValue<string>()} />
                            ),
                            header: ({ column }) => (
                              <SortableHeader column={column} label={t({ en: 'Title', es: 'Título', fr: 'Titre' })} />
                            ),
                            id: 'title'
                          },
                          {
                            accessorKey: 'kind',
                            cell: ({ getValue }) => <InstrumentKindCell kind={getValue<InstrumentKind>()} />,
                            header: ({ column }) => (
                              <SortableHeader column={column} label={t({ en: 'Kind', es: 'Tipo', fr: 'Type' })} />
                            ),
                            id: 'kind',
                            size: 140
                          }
                        ]}
                        data={instrumentInfo}
                        initialState={{ columnPinning: { right: ['kind'] } }}
                        tableName="dashboard-instruments"
                      />
                    </div>
                  ) : (
                    <p>
                      {t({
                        en: 'The instruments could not be loaded.',
                        es: 'No se pudieron cargar los instrumentos.',
                        fr: 'Impossible de charger les instruments.'
                      })}
                    </p>
                  )}
                </Dialog.Content>
              </Dialog>
            </div>
            <div
              className="group flex transform transition-all duration-300 hover:scale-105"
              data-testid="statistic-records"
            >
              <Dialog open={isRecordModalOpen} onOpenChange={setIsRecordModalOpen}>
                <Dialog.Trigger className="grow">
                  <StatisticCard
                    className={STATISTIC_CARD_CLASSNAME}
                    icon={
                      <DocumentTextIcon className="hidden h-12 w-12 text-purple-600 transition-transform duration-300 group-hover:scale-110 sm:block dark:text-purple-400" />
                    }
                    label={t({
                      en: 'Total Records',
                      es: 'Total de registros',
                      fr: "Nombre d'enregistrements"
                    })}
                    value={summaryQuery.data.counts.records}
                  />
                </Dialog.Trigger>
                <Dialog.Content data-spotlight-type="record-Modal-modal" data-testid="dashboard-record-Modal-dialog">
                  <Dialog.Header>
                    <Dialog.Title>
                      {t({
                        en: 'Number of Records',
                        es: 'Número de registros',
                        fr: "Nombre d'enregistrements"
                      })}
                    </Dialog.Title>
                  </Dialog.Header>
                  {instrumentInfo ? (
                    <Suspense fallback={<Spinner />}>
                      <RecordCountTable
                        groupId={currentGroup?.id}
                        instruments={instrumentInfo}
                        toInstrumentKey={instrumentKey}
                      />
                    </Suspense>
                  ) : (
                    <p>
                      {t({
                        en: 'The records could not be loaded.',
                        es: 'No se pudieron cargar los registros.',
                        fr: 'Impossible de charger les enregistrements.'
                      })}
                    </p>
                  )}
                </Dialog.Content>
              </Dialog>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:gap-6 lg:grid-cols-2">
          <ChartCard
            accent="blue"
            data-testid="dashboard-chart-records-sessions"
            icon={<DocumentTextIcon className="h-6 w-6 text-blue-600 dark:text-blue-400" />}
            subtitle={t({
              en: 'Activity over time',
              es: 'Actividad a lo largo del tiempo',
              fr: 'Activité au fil du temps'
            })}
            title={t({
              en: 'Records & Sessions Trend',
              es: 'Evolución de registros y sesiones',
              fr: 'Tendance des enregistrements et des sessions'
            })}
            windowSelect={
              <TrendWindowSelect
                className="w-full @sm:w-40"
                data-testid="dashboard-records-trend-window"
                value={recordTrendWindow}
                onChange={setRecordTrendWindow}
              />
            }
          >
            {/* recharts spaces legend items with an inline right margin, which also pushes the legend off
                centre; only an important class can replace it with an even margin on both sides. */}
            <div className="[&_.recharts-legend-item]:mx-4!">
              <ResponsiveContainer height={320} width="100%">
                <AreaChart data={combinedTrendsData} margin={{ bottom: 0, left: 0, right: 20, top: 10 }}>
                  <defs>
                    <linearGradient id="recordsGradient" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="5%" stopColor={chartColors.records.stroke} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={chartColors.records.stroke} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="sessionsGradient" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="5%" stopColor={chartColors.sessions.stroke} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={chartColors.sessions.stroke} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke={theme === 'dark' ? '#334155' : '#e2e8f0'}
                    strokeDasharray="3 3"
                    strokeOpacity={0.6}
                  />
                  <XAxis
                    axisLine={false}
                    dataKey="timestamp"
                    domain={['auto', 'auto']}
                    stroke={strokeColors[theme]}
                    tick={{ fontSize: 12 }}
                    tickFormatter={(timestamp: number) => {
                      return formatTrendTick(timestamp, summaryQuery.data.trends.records, {
                        language: resolvedLanguage,
                        timeZone
                      });
                    }}
                    tickLine={false}
                    type="number"
                  />
                  <YAxis
                    axisLine={false}
                    stroke={strokeColors[theme]}
                    tick={{ fontSize: 12 }}
                    tickLine={false}
                    width={40}
                  />
                  <Tooltip
                    content={({ active, label, payload }) => {
                      if (active && payload?.length) {
                        return (
                          <div style={tooltipStyles[theme]}>
                            <p className="mb-2 text-sm font-medium">{formatTooltipDate(label as number)}</p>
                            <div className="space-y-1">
                              <p className="font-semibold text-blue-600 dark:text-blue-400">
                                {recordsLabel}: {payload.find((p) => p.dataKey === 'records')?.value ?? 0}
                              </p>
                              <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                                {sessionsLabel}: {payload.find((p) => p.dataKey === 'sessions')?.value ?? 0}
                              </p>
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  {/* recharts sizes the legend to the plot area, which the chart's right margin shifts off the card's centre. */}
                  <Legend wrapperStyle={{ left: 0, paddingTop: 16, width: '100%' }} />
                  <Area
                    activeDot={{ fill: chartColors.records.stroke, r: 6, stroke: '#fff', strokeWidth: 2 }}
                    dataKey="records"
                    dot={{ fill: chartColors.records.stroke, r: 4, strokeWidth: 2 }}
                    fill="url(#recordsGradient)"
                    legendType="plainline"
                    name={recordsLabel}
                    stroke={chartColors.records.stroke}
                    strokeWidth={3}
                    type="monotone"
                  />
                  <Area
                    activeDot={{ fill: chartColors.sessions.stroke, r: 6, stroke: '#fff', strokeWidth: 2 }}
                    dataKey="sessions"
                    dot={{ fill: chartColors.sessions.stroke, r: 4, strokeWidth: 2 }}
                    fill="url(#sessionsGradient)"
                    legendType="plainline"
                    name={sessionsLabel}
                    stroke={chartColors.sessions.stroke}
                    strokeDasharray="6 4"
                    strokeWidth={3}
                    type="monotone"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
          <ChartCard
            accent="amber"
            data-testid="dashboard-chart-subjects-growth"
            icon={<UserIcon className="h-6 w-6 text-amber-600 dark:text-amber-400" />}
            subtitle={t({
              en: 'Growth trajectory',
              es: 'Trayectoria de crecimiento',
              fr: 'Trajectoire de croissance'
            })}
            title={t({
              en: 'Subjects Growth',
              es: 'Crecimiento de sujetos',
              fr: 'Croissance des sujets'
            })}
            windowSelect={
              <TrendWindowSelect
                className="w-full @sm:w-40"
                data-testid="dashboard-subjects-trend-window"
                value={subjectTrendWindow}
                onChange={setSubjectTrendWindow}
              />
            }
          >
            <ResponsiveContainer height={320} width="100%">
              <AreaChart
                data={summaryQuery.data.trends.subjects.slice().reverse()}
                // The bottom margin stands in for the records chart's legend, so the two x axes line up.
                margin={{ bottom: 40, left: 0, right: 20, top: 10 }}
              >
                <defs>
                  <linearGradient id="subjectsGradient" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="5%" stopColor={chartColors.subjects.stroke} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={chartColors.subjects.stroke} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke={theme === 'dark' ? '#334155' : '#e2e8f0'}
                  strokeDasharray="3 3"
                  strokeOpacity={0.6}
                />
                <XAxis
                  axisLine={false}
                  dataKey="timestamp"
                  domain={['auto', 'auto']}
                  stroke={strokeColors[theme]}
                  tick={{ fontSize: 12 }}
                  tickFormatter={(timestamp: number) => {
                    return formatTrendTick(timestamp, summaryQuery.data.trends.subjects, {
                      language: resolvedLanguage,
                      timeZone
                    });
                  }}
                  tickLine={false}
                  type="number"
                />
                <YAxis
                  axisLine={false}
                  stroke={strokeColors[theme]}
                  tick={{ fontSize: 12 }}
                  tickLine={false}
                  width={40}
                />
                <Tooltip
                  content={({ active, label, payload }) => {
                    if (active && payload?.length) {
                      return (
                        <div style={tooltipStyles[theme]}>
                          <p className="mb-2 text-sm font-medium">{formatTooltipDate(label as number)}</p>
                          <p className="font-semibold text-amber-600 dark:text-amber-400">
                            {t({
                              en: 'Subjects',
                              es: 'Sujetos',
                              fr: 'Sujets'
                            })}
                            : {payload[0]?.value}
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  activeDot={{ fill: chartColors.subjects.stroke, r: 6, stroke: '#fff', strokeWidth: 2 }}
                  dataKey="value"
                  dot={{ fill: chartColors.subjects.stroke, r: 4, strokeWidth: 2 }}
                  fill="url(#subjectsGradient)"
                  stroke={chartColors.subjects.stroke}
                  strokeWidth={3}
                  type="monotone"
                />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </section>
    </div>
  );
};

export const Route = createFileRoute('/_app/dashboard')({
  beforeLoad: () => {
    requireGroupAccess(useAppStore.getState());
  },
  component: RouteComponent,
  loader: async ({ context }) => {
    const { currentGroup, currentUser } = useAppStore.getState();

    const canRead = (...subjects: AppSubjectName[]) => {
      return subjects.every((subject) => currentUser?.ability.can('read', subject));
    };

    // Signing in opens this page, so a user it is not for goes to one they can use. None of these
    // redirects here, and the last takes no permission.
    if (!canRead('Instrument', 'InstrumentRecord', 'Session', 'Subject', 'User')) {
      if (canStartSession({ currentGroup, currentUser })) {
        throw redirect({ to: '/session/start-session' });
      }
      throw redirect({ to: canRead('InstrumentRecord', 'Subject') ? '/datahub/subjects' : '/about' });
    }

    await context.queryClient.ensureQueryData(
      summaryQueryOptions({
        params: {
          groupId: currentGroup?.id
        }
      })
    );
  }
});
