/**
 * Keeps a libui `DataTable` body at least five rows tall, so a table holding one or two rows does not
 * collapse to a sliver. A row holding a button is 41px: a 24px control, 16px of padding, a 1px rule.
 * libui exposes no prop for this, so the class reaches its body through the `data-testid` it renders.
 */
export const MIN_TABLE_BODY_HEIGHT = '[&_[data-testid=data-table-body]]:min-h-[205px]';

/**
 * The one column a server-mode table's sorting state names, narrowed to the columns the endpoint can
 * order by. libui disables sort removal, so a change always names a column; any other state is a
 * column declared sortable that the endpoint does not know.
 */
export function readServerSort<TSortBy extends string>(
  state: { desc: boolean; id: string }[],
  sortableColumns: readonly TSortBy[]
): { sortBy: TSortBy; sortOrder: 'asc' | 'desc' } {
  for (const { desc, id } of state) {
    const sortBy = sortableColumns.find((column) => column === id);
    if (sortBy) {
      return { sortBy, sortOrder: desc ? 'desc' : 'asc' };
    }
  }
  throw new Error(`Cannot sort server-mode table by: ${JSON.stringify(state)}`);
}

/** The narrowest a column sharing the slack becomes, unless it declares a `minSize` of its own */
export const MIN_FLEXIBLE_COLUMN_WIDTH = 150;

export type ColumnWidthSpec = {
  /** The width the column always takes, or undefined for a column that shares the slack */
  fixedWidth: number | undefined;
  minWidth: number;
};

/**
 * The width of each column, in order: a fixed column takes its own width and the rest share what is
 * left in proportion to their minimums, so a column that needs twice the room gets twice the slack,
 * and none becomes narrower than its minimum. When the minimums do not fit, the columns overflow and
 * the table scrolls sideways rather than squeezing any of them further. With no column left to share
 * the slack, every column shares it.
 */
export function fitColumnWidths(columns: readonly ColumnWidthSpec[], availableWidth: number): number[] {
  const hasFlexibleColumn = columns.some((column) => column.fixedWidth === undefined);
  const fixedWidthOf = (column: ColumnWidthSpec) => (hasFlexibleColumn ? column.fixedWidth : undefined);
  let fixedTotal = 0;
  let flexibleMinTotal = 0;
  for (const column of columns) {
    const fixedWidth = fixedWidthOf(column);
    if (fixedWidth === undefined) {
      flexibleMinTotal += column.minWidth;
    } else {
      fixedTotal += fixedWidth;
    }
  }
  const slackPerMinPixel = (availableWidth - fixedTotal) / flexibleMinTotal;
  return columns.map((column) => {
    // Whole pixels, so rounding never makes the columns a pixel wider than the table and scroll it.
    return fixedWidthOf(column) ?? Math.max(Math.floor(column.minWidth * slackPerMinPixel), column.minWidth);
  });
}
