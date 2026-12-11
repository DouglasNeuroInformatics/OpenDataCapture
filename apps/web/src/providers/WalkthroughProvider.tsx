import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Button, Card } from '@douglasneuroinformatics/libui/components';
import { useEventListener, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { useNavigate } from '@tanstack/react-router';
import { mean } from 'lodash-es';
import { XIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { match } from 'ts-pattern';

import { WalkthroughPicker } from '@/components/WalkthroughPicker';
import { config } from '@/config';
import { useBulkRemoteAssignmentsWalkthroughSteps } from '@/hooks/useBulkRemoteAssignmentsWalkthroughSteps';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useRemoteAssignmentWalkthroughSteps } from '@/hooks/useRemoteAssignmentWalkthroughSteps';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useWelcomeWalkthroughSteps } from '@/hooks/useWelcomeWalkthroughSteps';
import { useAppStore } from '@/store';
import type { WalkthroughName } from '@/store/types';
import { availableWalkthroughs, waitForTarget } from '@/utils/walkthrough';
import type { WalkthroughStep } from '@/utils/walkthrough';

/** The least room left between the tutorial card and the edge of the viewport */
const POPOVER_VIEWPORT_MARGIN = 16;

/**
 * Whether the user is already where a step takes place, so arriving at it navigates over nothing. The
 * search has to match exactly: a page that reads its own search params is a different screen with a
 * different one, and the bulk wizard is remounted by being left for the page without them.
 */
const isAtStepLocation = ({ search = {}, to }: WalkthroughStep['navigateOptions']) => {
  if (window.location.pathname !== to) {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  const keys = new Set([...params.keys(), ...Object.keys(search)]);
  return [...keys].every((key) => params.get(key) === (search[key] ?? null));
};

type WalkthroughProps = {
  name: WalkthroughName;
  steps: WalkthroughStep[];
};

const Walkthrough = ({ name, steps }: WalkthroughProps) => {
  const setIsWalkthroughComplete = useAppStore((store) => store.setIsWalkthroughComplete);
  const endSession = useAppStore((store) => store.endSession);
  const { t } = useTranslation();
  const setActiveWalkthrough = useAppStore((store) => store.setActiveWalkthrough);
  const [index, setIndex] = useState(0);
  const [popoverPosition, setPopoverPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const targetRef = useRef<HTMLElement | null>(null);
  /** The step being set up, so dismissing the walkthrough stops it as leaving the step would. */
  const stepRef = useRef(new AbortController());
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();

  // Closed the same way the card's own dismissal closes it, so the example session never outlives
  // the walkthrough: a store left holding it disables the very menu item that starts a tutorial.
  useEventListener('resize', () => handleClose(), undefined, { once: true });

  const currentStep = steps[index]!;
  const isLastStep = index === steps.length - 1;
  /** The welcome walkthrough is the only one that opens on its own, so the only one to complete. */
  const isCompletable = name === 'WELCOME';

  const removeSpotlight = () => {
    if (targetRef.current) {
      targetRef.current.setAttribute('data-spotlight', 'false');
      targetRef.current.removeAttribute('inert');
    }
  };

  // No index reset: the card stays mounted while it animates out, so a reset here would re-run the
  // first step's effect and navigate the user away from the page they closed the walkthrough on. A
  // walkthrough opened again is a new one, which starts at its first step.
  const handleClose = () => {
    // The card is still mounted while it animates out, so without this the step would go on
    // clicking, spotlighting and scrolling the page the user has just been handed back.
    stepRef.current.abort();
    endSession();
    removeSpotlight();
    setActiveWalkthrough(null);
  };

  useLayoutEffect(() => {
    // Everything the step waits for stops where the step is left: a navigation that arrived late
    // would move a user who has closed the walkthrough, and a spotlight would land on a stale page.
    const controller = new AbortController();
    stepRef.current = controller;
    currentStep.onBeforeNavigate?.();
    if (!isAtStepLocation(currentStep.navigateOptions)) {
      void navigate({
        search: currentStep.navigateOptions.search,
        state: currentStep.navigateOptions.state,
        to: currentStep.navigateOptions.to
      });
    }
    void (async function () {
      // After the navigation, so that a step arrived at from another page acts on its own page: the
      // controls it clicks are waited for, since that page may still be rendering.
      await currentStep.onBeforeQuery?.(controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      const target = await waitForTarget(currentStep.target, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      // Rendered unconditionally, and mounted for as long as this step is the current one, which the
      // abort check above has just established.
      const popover = popoverRef.current!;
      const popoverHeight = popover.clientHeight;
      const popoverWidth = popover.clientWidth;
      // Aligned to the target, then held inside the viewport: a target near an edge would otherwise
      // push the card, and its close button, off the screen.
      const placeAt = (x: number, y: number) => {
        const maxX = window.innerWidth - popoverWidth - POPOVER_VIEWPORT_MARGIN;
        const maxY = window.innerHeight - popoverHeight - POPOVER_VIEWPORT_MARGIN;
        setPopoverPosition({
          x: Math.max(POPOVER_VIEWPORT_MARGIN, Math.min(x, maxX)),
          y: Math.max(POPOVER_VIEWPORT_MARGIN, Math.min(y, maxY))
        });
      };
      if (!target) {
        console.error(`Failed to find element with query: ${currentStep.target}`);
        // The step still has something to say — a feature this group has no data for, say — so the
        // card is centred rather than left wherever the step before it put it.
        placeAt((window.innerWidth - popoverWidth) / 2, (window.innerHeight - popoverHeight) / 2);
        return;
      }
      targetRef.current = target;
      target.setAttribute('data-spotlight', 'true');
      // Spotlighted is for looking at: the stylesheet takes the mouse away, and `inert` takes the
      // keyboard and assistive technology with it. Without it the create dialog this walkthrough
      // opens keeps focus on its own submit button, where Enter would send the example assignment.
      target.setAttribute('inert', '');
      // A target below the fold would otherwise be spotlighted where the user cannot see it.
      target.scrollIntoView({ block: 'nearest' });
      const rect = target.getBoundingClientRect();
      match(currentStep.position)
        .with('bottom-left', () => placeAt(rect.left, rect.bottom + 20))
        .with('bottom-right', () => placeAt(rect.right - popoverWidth, rect.bottom + 20))
        .with('bottom-center', () => placeAt(mean([rect.left, rect.right]) - popoverWidth / 2, rect.bottom + 20))
        .with('top-left', () => placeAt(rect.left, rect.top - popoverHeight - 20))
        .exhaustive();
    })();
    return () => {
      controller.abort();
      removeSpotlight();
    };
  }, [index]);

  return (
    <React.Fragment>
      <motion.div
        animate={{ opacity: 1 }}
        className="fixed inset-0 z-30 bg-black/30 backdrop-blur-[1px]"
        exit={{ opacity: 0 }}
        initial={{ opacity: 0 }}
      />
      <motion.div
        animate={{ opacity: 100, x: popoverPosition.x, y: popoverPosition.y }}
        // Over a dialog the step is describing, and clickable in spite of it: a modal dialog turns
        // off pointer events everywhere outside itself.
        className="pointer-events-auto fixed top-0 left-0 z-60"
        data-testid="walkthrough-card"
        exit={{ opacity: 0 }}
        initial={{ opacity: 0, x: popoverPosition.x, y: popoverPosition.y }}
        ref={popoverRef}
      >
        <Card className="max-w-md">
          <Card.Header className="pb-4">
            <Card.Title className="mr-4">{currentStep.title}</Card.Title>
            <Button
              className="absolute top-2 right-2"
              data-testid="walkthrough-close"
              size="icon"
              type="button"
              variant="ghost"
              onClick={handleClose}
            >
              <XIcon className="h-4 w-4" />
            </Button>
          </Card.Header>
          <Card.Content className="text-muted-foreground text-sm">{currentStep.content}</Card.Content>
          <Card.Footer className="flex items-end justify-end gap-3">
            {/* Hidden on the last step, where "Done" already marks the walkthrough complete. */}
            {isCompletable && !isLastStep && !index && (
              <Button
                data-testid="walkthrough-dont-show-again"
                type="button"
                variant="outline"
                onClick={() => {
                  setIsWalkthroughComplete(true);
                  handleClose();
                }}
              >
                {t({
                  en: "Don't Show Again",
                  es: 'No volver a mostrar',
                  fr: 'Ne plus afficher'
                })}
              </Button>
            )}
            {index > 0 && (
              <Button
                data-testid="walkthrough-back"
                type="button"
                variant="outline"
                onClick={() => setIndex(index - 1)}
              >
                {t({
                  en: 'Back',
                  es: 'Atrás',
                  fr: 'Retour'
                })}
              </Button>
            )}
            {/* A modal dialog this walkthrough spotlights takes the rest of the page, this card
                included, out of the accessibility tree, so the e2e suite drives the card by test id
                rather than by role. */}
            <Button
              data-testid={isLastStep ? 'walkthrough-done' : 'walkthrough-next'}
              type="button"
              onClick={() => {
                if (isLastStep) {
                  if (isCompletable) {
                    setIsWalkthroughComplete(true);
                  }
                  handleClose();
                } else {
                  setIndex(index + 1);
                }
              }}
            >
              {isLastStep
                ? t({
                    en: 'Done',
                    es: 'Listo',
                    fr: 'Terminer'
                  })
                : t({
                    en: 'Next',
                    es: 'Siguiente',
                    fr: 'Suivant'
                  })}
            </Button>
          </Card.Footer>
        </Card>
      </motion.div>
    </React.Fragment>
  );
};

export const WalkthroughProvider: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const activeWalkthrough = useAppStore((store) => store.activeWalkthrough);
  const currentGroup = useAppStore((store) => store.currentGroup);
  const currentUser = useAppStore((store) => store.currentUser);
  const isDisclaimerAccepted = useAppStore((store) => store.isDisclaimerAccepted);
  const isWalkthroughComplete = useAppStore((store) => store.isWalkthroughComplete);
  const setActiveWalkthrough = useAppStore((store) => store.setActiveWalkthrough);
  const setupStateQuery = useSetupStateQuery();
  const isDesktop = useIsDesktop();
  const bulkRemoteAssignmentsSteps = useBulkRemoteAssignmentsWalkthroughSteps();
  const remoteAssignmentSteps = useRemoteAssignmentWalkthroughSteps();
  const welcomeSteps = useWelcomeWalkthroughSteps();

  useEffect(() => {
    if (isDisclaimerAccepted && !isWalkthroughComplete && !(import.meta.env.DEV && config.dev.disableTutorial)) {
      setActiveWalkthrough('WELCOME');
    }
  }, [isDisclaimerAccepted, isWalkthroughComplete]);

  if (!isDesktop) {
    return children;
  }

  const ability = currentUser?.ability;
  const walkthroughName = activeWalkthrough === 'PICKER' ? null : activeWalkthrough;
  const walkthroughs = availableWalkthroughs({
    canCreateRemoteAssignment:
      config.setup.isGatewayEnabled &&
      Boolean(ability?.can('create', 'Assignment')) &&
      Boolean(ability?.can('read', 'Assignment')),
    canReadSubjects: Boolean(ability?.can('read', 'Subject')),
    canStartSession: Boolean(ability?.can('create', 'Session')),
    hasGroup: currentGroup !== null,
    isBulkRemoteAssignmentsEnabled: Boolean(setupStateQuery.data.isBulkRemoteAssignmentsEnabled)
  });
  const steps: { [K in WalkthroughName]: WalkthroughStep[] } = {
    BULK_REMOTE_ASSIGNMENTS: bulkRemoteAssignmentsSteps,
    REMOTE_ASSIGNMENT: remoteAssignmentSteps,
    WELCOME: welcomeSteps
  };

  return (
    <React.Fragment>
      {children}
      <WalkthroughPicker
        isOpen={activeWalkthrough === 'PICKER'}
        walkthroughs={walkthroughs}
        onDismiss={() => setActiveWalkthrough(null)}
        onSelect={setActiveWalkthrough}
      />
      <AnimatePresence>
        {/* Keyed, so a tutorial started after another is a new card that begins at its own first step,
            rather than the previous one's fiber reused with the step it was left on. */}
        {walkthroughName && <Walkthrough key={walkthroughName} name={walkthroughName} steps={steps[walkthroughName]} />}
      </AnimatePresence>
    </React.Fragment>
  );
};
