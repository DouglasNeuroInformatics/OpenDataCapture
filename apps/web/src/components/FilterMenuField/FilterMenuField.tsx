import React from 'react';

type FilterMenuFieldProps = {
  children: React.ReactNode;
  /** Read out before the label, for a label such as "Min:" that says nothing without its heading */
  group?: string;
  label: string;
};

/** One row of a filter menu: a label, and at the far end the native control it wraps and so names. */
export const FilterMenuField = ({ children, group, label }: FilterMenuFieldProps) => (
  <label className="relative flex items-center justify-between gap-1 rounded-xs px-2 pt-1.5 pb-1 text-sm transition-colors">
    <span className="pb-1">
      {group && <span className="sr-only">{group} </span>}
      {label}
    </span>
    {children}
  </label>
);
