import { useEffect, useState } from 'react';

import { Tabs } from '@douglasneuroinformatics/libui/components';
import { cn } from '@douglasneuroinformatics/libui/utils';

type SectionTab<TValue extends string> = {
  label: string;
  value: TValue;
};

type SectionTabsProps<TValue extends string> = {
  /** Set on the list; each tab gets it suffixed with its own value. */
  'data-testid': string;
  onValueChange: (value: TValue) => void;
  tabs: readonly SectionTab<TValue>[];
  value: TValue;
};

/**
 * Switches between the sections of a page. Only the tab row is rendered: the caller renders the
 * section for `value`, so it can keep that section's state when the tab is left and returned to.
 */
export const SectionTabs = <TValue extends string>({
  'data-testid': testId,
  onValueChange,
  tabs,
  value
}: SectionTabsProps<TValue>) => {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [activeTrigger, setActiveTrigger] = useState<HTMLButtonElement | null>(null);
  const [hiddenTabs, setHiddenTabs] = useState({ after: false, before: false });

  useEffect(() => {
    if (!scroller) {
      return;
    }
    const measure = () => {
      setHiddenTabs({
        after: Math.ceil(scroller.scrollLeft + scroller.clientWidth) < scroller.scrollWidth,
        before: scroller.scrollLeft > 0
      });
    };
    measure();
    // The row's own width changes with the viewport, and the list's with the language of its labels.
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    for (const list of scroller.children) {
      observer.observe(list);
    }
    scroller.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', measure);
    };
  }, [scroller]);

  // A tab chosen while part of it is scrolled out of the row is brought fully into it.
  useEffect(() => {
    if (!scroller || !activeTrigger) {
      return;
    }
    const start = activeTrigger.offsetLeft;
    const end = start + activeTrigger.offsetWidth;
    if (start < scroller.scrollLeft) {
      scroller.scrollTo({ behavior: 'smooth', left: start });
    } else if (end > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollTo({ behavior: 'smooth', left: end - scroller.clientWidth });
    }
  }, [scroller, activeTrigger]);

  return (
    <Tabs value={value} onValueChange={(selected) => onValueChange(tabs.find((tab) => tab.value === selected)!.value)}>
      {/* Underlined rather than libui's filled pill: the pill is one page tint on another, and the
          rule keeps to the surrounding card's own vocabulary. The rule under the row is an inset shadow
          on this wrapper rather than a border on the list, so it stays put while the tabs scroll, and the
          active tab's underline, drawn inside the scrolling row, is painted over it instead of clipped. */}
      <div className="shadow-[inset_0_-1px_0_var(--color-border)]">
        <div
          className={cn(
            'relative scrollbar-hidden overflow-x-auto',
            hiddenTabs.before && 'mask-l-from-[calc(100%-2rem)]',
            hiddenTabs.after && 'mask-r-from-[calc(100%-2rem)]'
          )}
          data-testid={`${testId}-scroller`}
          ref={setScroller}
        >
          <Tabs.List
            className="h-auto w-max min-w-full justify-start gap-6 rounded-none bg-transparent p-0"
            data-testid={testId}
          >
            {tabs.map((tab) => (
              <Tabs.Trigger
                className="text-muted-foreground hover:text-foreground data-[state=active]:text-foreground rounded-none border-b-2 border-transparent px-1 pt-1 pb-3 font-semibold data-[state=active]:border-slate-600 data-[state=active]:bg-transparent data-[state=active]:shadow-none dark:data-[state=active]:border-sky-500"
                data-testid={`${testId}-${tab.value}`}
                key={tab.value}
                ref={tab.value === value ? setActiveTrigger : undefined}
                value={tab.value}
              >
                {tab.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </div>
      </div>
    </Tabs>
  );
};
