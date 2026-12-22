/** Where a navigation control is drawn: the desktop sidebar, always dark, or the mobile drawer, which follows the theme. */
export type NavSurface = 'drawer' | 'sidebar';

export type NavSurfaceClasses = {
  divider: string;
  focus: string;
  hover: string;
  panel: string;
  /** The colour of a focus ring, where libui's own is too dark to see on the surface. */
  ring: string;
  text: string;
};

export const NAV_SURFACE_CLASSES: { [K in NavSurface]: NavSurfaceClasses } = {
  drawer: {
    divider: 'bg-slate-200 dark:bg-slate-700',
    focus: 'focus:bg-slate-200 focus:text-slate-900 dark:focus:bg-slate-700 dark:focus:text-slate-100',
    hover: 'hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-700 dark:hover:text-slate-100',
    panel: 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800',
    ring: 'dark:focus-visible:ring-slate-400',
    text: 'text-slate-700 dark:text-slate-300'
  },
  sidebar: {
    divider: 'bg-slate-700',
    focus: 'focus:bg-slate-700 focus:text-slate-100',
    hover: 'hover:bg-slate-700 hover:text-slate-100',
    panel: 'border-slate-700 bg-slate-800',
    ring: 'focus-visible:ring-slate-400',
    text: 'text-slate-300'
  }
};
