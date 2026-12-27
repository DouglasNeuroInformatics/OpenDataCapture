import type { ReactNode } from 'react';

type EmptyStateProps = {
  children: ReactNode;
};

/** Stands in for content there is nothing to show of, saying why or what to do about it. */
export const EmptyState = ({ children }: EmptyStateProps) => (
  <div className="text-muted-foreground border-border rounded-md border border-dashed p-3 text-sm">{children}</div>
);
