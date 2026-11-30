import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';

import { DataTable as LibuiDataTable } from '@douglasneuroinformatics/libui/components';
import type { DataTableProps as LibuiDataTableProps, TanstackTable } from '@douglasneuroinformatics/libui/components';

import { savedTableViews } from '@/services/table-views';
import { fitColumnWidths, MIN_FLEXIBLE_COLUMN_WIDTH } from '@/utils/data-table';

/** The width of the row-actions column libui appends, pinned right, to a table with row actions */
const ROW_ACTIONS_COLUMN_WIDTH = 64;

/** The id Tanstack gives a column: its own, else its accessor key, else its string header */
function columnIdOf<TRow extends TanstackTable.RowData>(column: TanstackTable.ColumnDef<TRow>): string {
  if (column.id !== undefined) {
    return column.id;
  }
  if ('accessorKey' in column) {
    return String(column.accessorKey).replaceAll('.', '_');
  }
  // Tanstack throws for a column with no id, no accessor key and no string header, so what is left
  // has a string header.
  return column.header as string;
}

/**
 * The columns in the order pinning displays them, each sized by `fitColumnWidths`: a pinned column
 * with a `size` keeps it and the others share the rest, as libui's own sizing intends. libui instead
 * caps how many unpinned columns fit each breakpoint and pushes the rest off-screen, squeezes the
 * unpinned ones to nothing once the pinned ones fill a narrow screen, and keeps the pinned ones
 * sticky over them. So the widths are set here, as each column's `minSize` and `maxSize`, which
 * Tanstack clamps libui's sizes to, and the pinning is taken out of libui's hands. A table whose
 * columns outgrow it then scrolls sideways as a whole.
 */
function fitColumns<TRow extends TanstackTable.RowData>(
  columns: TanstackTable.ColumnDef<TRow>[],
  { left = [], right = [] }: TanstackTable.ColumnPinningState,
  availableWidth: null | number
): TanstackTable.ColumnDef<TRow>[] {
  const pinOrder = (column: TanstackTable.ColumnDef<TRow>) => {
    const id = columnIdOf(column);
    if (left.includes(id)) {
      return [0, left.indexOf(id)] as const;
    }
    return right.includes(id) ? ([2, right.indexOf(id)] as const) : ([1, columns.indexOf(column)] as const);
  };
  const ordered = columns.toSorted((a, b) => {
    const [groupA, indexA] = pinOrder(a);
    const [groupB, indexB] = pinOrder(b);
    return groupA - groupB || indexA - indexB;
  });
  if (availableWidth === null) {
    return ordered;
  }
  const widths = fitColumnWidths(
    ordered.map((column) => ({
      fixedWidth: pinOrder(column)[0] === 1 ? undefined : column.size,
      minWidth: column.minSize ?? MIN_FLEXIBLE_COLUMN_WIDTH
    })),
    availableWidth
  );
  return ordered.map((column, index) => ({
    ...column,
    enableResizing: false,
    maxSize: widths[index],
    minSize: widths[index]
  }));
}

/**
 * The content width of libui's scroll container, which is what its columns share: inside its border
 * and inside any padding a caller gives the table. Null until measured, and for a table that keeps
 * libui's own breakpoints.
 */
function useContainerWidth(enabled: boolean, tableName: string) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<null | number>(null);
  // A table renamed in place remounts libui's subtree, scroll container included, so the new one is
  // found and observed again.
  useEffect(() => {
    if (!enabled) {
      return;
    }
    // libui renders the body inside a sizing wrapper inside the scroll container, on every render.
    const container = rootRef.current!.querySelector('[data-testid=data-table-body]')!.parentElement!.parentElement!;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        // A hidden table measures nothing, and its columns would collapse to their minimums, as
        // libui's own observer guards against too.
        if (entry.contentRect.width > 0) {
          setWidth(entry.contentRect.width);
        }
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [enabled, tableName]);
  return { rootRef, width };
}

/**
 * libui hands the Tanstack table to no prop that every table renders: the toggles and the search
 * callback are skipped under `disableSearch`. Every visible column renders its header, so each
 * header captures it.
 */
function withTableCapture<TRow extends TanstackTable.RowData>(
  columns: TanstackTable.ColumnDef<TRow>[],
  tableRef: RefObject<null | TanstackTable.Table<TRow>>
): TanstackTable.ColumnDef<TRow>[] {
  if (!columns.some((column) => column.header !== undefined)) {
    throw new Error('Expected at least one DataTable column to define a header');
  }
  return columns.map((column) => {
    const { header: Header } = column;
    if (Header === undefined) {
      return column;
    }
    // Tanstack names a column without an id or accessorKey after its string header, so replacing
    // that header with a function would rename the column unless the id is kept.
    const id = column.id ?? ('accessorKey' in column || typeof Header !== 'string' ? undefined : Header);
    return {
      ...column,
      header: (context: TanstackTable.HeaderContext<TRow, unknown>) => {
        tableRef.current = context.table;
        return typeof Header === 'function' ? <Header {...context} /> : Header;
      },
      id
    } as TanstackTable.ColumnDef<TRow>;
  });
}

/**
 * Tanstack sends a table back to page one whenever its rows recompute, so a refetch of the same
 * list would undo the page restored on return. The table returns to page one only when what
 * selects or orders its rows changes, which is when the page the user was on stops meaning anything.
 */
function keepPageAcrossRefetches<TRow extends TanstackTable.RowData>(table: TanstackTable.Table<TRow>) {
  const returnToFirstPageOnChange = <TKey extends 'columnFilters' | 'globalFilter' | 'sorting'>(
    key: TKey,
    onChange: TanstackTable.OnChangeFn<TanstackTable.TableState[TKey]> | undefined
  ): TanstackTable.OnChangeFn<TanstackTable.TableState[TKey]> => {
    return (updater) => {
      const previous = JSON.stringify(table.getState()[key]);

      onChange!(updater);
      if (JSON.stringify(table.getState()[key]) !== previous) {
        table.setPageIndex(0);
      }
    };
  };
  // libui's store rebuilds the options from the previous ones on every update, so these survive it.
  table.setOptions((options) => ({
    ...options,
    autoResetPageIndex: false,
    onColumnFiltersChange: returnToFirstPageOnChange('columnFilters', options.onColumnFiltersChange),
    onGlobalFilterChange: returnToFirstPageOnChange('globalFilter', options.onGlobalFilterChange),
    onSortingChange: returnToFirstPageOnChange('sorting', options.onSortingChange)
  }));
}

const ClientDataTable = <TRow extends TanstackTable.RowData>({
  pageResetKey,
  tableName,
  ...props
}: Extract<DataTableProps<TRow>, { mode?: 'client' }>) => {
  const tableRef = useRef<null | TanstackTable.Table<TRow>>(null);
  const [savedView] = useState(() => savedTableViews.get(tableName));
  const columns = useMemo(() => withTableCapture(props.columns, tableRef), [props.columns]);
  const serializedPageResetKey = JSON.stringify(pageResetKey);
  const pageResetKeyRef = useRef(serializedPageResetKey);

  useEffect(() => {
    const table = tableRef.current!;
    keepPageAcrossRefetches(table);
    if (savedView) {
      table.setPageIndex(savedView.pageIndex);
    }
    const columnFiltersOnOpen = JSON.stringify(table.getState().columnFilters);
    const pageResetKeyOnOpen = serializedPageResetKey;
    return () => {
      const { columnFilters, globalFilter, pagination, sorting } = table.getState();
      const isFiltered =
        Boolean(globalFilter) ||
        JSON.stringify(columnFilters) !== columnFiltersOnOpen ||
        pageResetKeyRef.current !== pageResetKeyOnOpen;
      savedTableViews.set(tableName, { pageIndex: isFiltered ? 0 : pagination.pageIndex, sorting });
    };
  }, []);

  useEffect(() => {
    if (pageResetKeyRef.current !== serializedPageResetKey) {
      pageResetKeyRef.current = serializedPageResetKey;
      tableRef.current!.setPageIndex(0);
    }
  }, [serializedPageResetKey]);

  useEffect(() => {
    const table = tableRef.current!;
    // Rows still loading would clamp a restored page to the first before they arrive.
    if (props.data.length === 0) {
      return;
    }
    const lastPageIndex = Math.max(table.getPageCount() - 1, 0);
    if (table.getState().pagination.pageIndex > lastPageIndex) {
      table.setPageIndex(lastPageIndex);
    }
  }, [props.data]);

  return (
    <LibuiDataTable
      {...props}
      columns={columns}
      initialState={{ ...props.initialState, sorting: savedView?.sorting ?? props.initialState?.sorting }}
      tableName={tableName}
    />
  );
};

/**
 * The libui `DataTable`, returning to the page and sort the user left it on. libui keeps both in
 * state that unmounts with the table, so without this a list opened again from a row's page always
 * starts on page one.
 *
 * A view left while searching or filtering keeps its sort but not its page: the search box always
 * opens empty, so the saved page would index rows the user never saw. A server-mode table is passed
 * through untouched, since its caller already holds the page and sort it requests.
 */
export const DataTable = <TRow extends TanstackTable.RowData>(props: DataTableProps<TRow>) => {
  // A caller passing breakpoints has chosen libui's layout, one page of columns per breakpoint.
  const isFitted = props.columnBreakpoints === undefined;
  const { rootRef, width } = useContainerWidth(isFitted, props.tableName);
  const availableWidth = width === null ? null : width - (props.rowActions ? ROW_ACTIONS_COLUMN_WIDTH : 0);
  const columns = useMemo(() => {
    return isFitted
      ? fitColumns(props.columns, props.initialState?.columnPinning ?? {}, availableWidth)
      : props.columns;
  }, [availableWidth, isFitted, props.columns, props.initialState?.columnPinning]);
  const layout = isFitted ? { columns, initialState: { ...props.initialState, columnPinning: undefined } } : {};

  let table: ReactNode;
  if (props.mode === 'server') {
    const { pageResetKey: _, ...serverProps } = props;
    table = <LibuiDataTable {...serverProps} {...layout} />;
  } else {
    // Keyed by name, so a table renamed in place (a group switch, say) restores and saves its own view.
    table = <ClientDataTable key={props.tableName} {...props} {...layout} />;
  }
  // `contents`, so the element that holds the measured container adds no box to the caller's layout.
  return (
    <div className="contents" ref={rootRef}>
      {table}
    </div>
  );
};

export type DataTableProps<TRow extends TanstackTable.RowData> = LibuiDataTableProps<TRow> & {
  /**
   * The filters a caller applies to `data` itself, outside the table's search and column filters.
   * The table returns to page one when it changes; any other change of `data` is taken for a
   * refetch of the same rows, which keeps the page.
   */
  pageResetKey?: unknown;
  /** Keys the page and sort this table returns to after the user leaves it, so it must be unique */
  tableName: string;
};
