import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Button, Card } from '@douglasneuroinformatics/libui/components';
import { useEventListener, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Language } from '@opendatacapture/schemas/core';
import { useNavigate } from '@tanstack/react-router';
import { clamp, mean } from 'lodash-es';
import { XIcon } from 'lucide-react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { match } from 'ts-pattern';

import { WalkthroughPicker } from '@/components/WalkthroughPicker';
import { config } from '@/config';
import { useBulkRemoteAssignmentsWalkthroughSteps } from '@/hooks/useBulkRemoteAssignmentsWalkthroughSteps';
import { useEmailTemplatesWalkthroughSteps } from '@/hooks/useEmailTemplatesWalkthroughSteps';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import { useManageGroupWalkthroughSteps } from '@/hooks/useManageGroupWalkthroughSteps';
import { useRemoteAssignmentWalkthroughSteps } from '@/hooks/useRemoteAssignmentWalkthroughSteps';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useShownWalkthrough } from '@/hooks/useShownWalkthrough';
import { useWelcomeWalkthroughSteps } from '@/hooks/useWelcomeWalkthroughSteps';
import { useAppStore } from '@/store';
import type { WalkthroughName } from '@/store/types';
import { canReadCurrentGroup, canStartSession } from '@/utils/group-access';
import { availableWalkthroughs, DEMO_SESSION, waitForTarget } from '@/utils/walkthrough';
import type { WalkthroughStep, WalkthroughStepPosition } from '@/utils/walkthrough';

/** The least room left between the tutorial card and the edge of the viewport */
const POPOVER_VIEWPORT_MARGIN = 16;

/** The gap between the tutorial card and the element it points at. */
const POPOVER_TARGET_GAP = 20;

/** The keys that activate whatever control holds focus, which during a tutorial is the card's own. */
const ACTIVATION_KEYS = ['Enter', ' '];

/** Held outside the component: the listener is re-registered whenever its options are a new object. */
const CAPTURE_PHASE = { capture: true } as const;

/** Where the last card of a tutorial sends a user for more than it can show. Spanish has no docs. */
const DOCS_URLS = {
  en: 'https://opendatacapture.org/en/docs',
  es: 'https://opendatacapture.org/en/docs',
  fr: 'https://opendatacapture.org/fr/docs'
} as const satisfies { [L in Language]: string };

/** What the last card of each tutorial thanks the user for, named as the tutorial menu names it. */
const COMPLETION_MESSAGES = {
  BULK_REMOTE_ASSIGNMENTS: {
    en: 'Thanks for completing the Remote Assignments for a Group tutorial.',
    es: 'Gracias por completar el tutorial de tareas remotas para un grupo.',
    fr: "Merci d'avoir terminé le tutoriel des tâches à distance pour un groupe."
  },
  EMAIL_TEMPLATES: {
    en: 'Thanks for completing the Group Email Templates tutorial.',
    es: 'Gracias por completar el tutorial de plantillas de correo del grupo.',
    fr: 'Merci d’avoir terminé le tutoriel des modèles de courriel du groupe.'
  },
  MANAGE_GROUP: {
    en: 'Thanks for completing the Managing Your Group tutorial.',
    es: 'Gracias por completar el tutorial de gestión de su grupo.',
    fr: 'Merci d’avoir terminé le tutoriel de gestion de votre groupe.'
  },
  REMOTE_ASSIGNMENT: {
    en: 'Thanks for completing the Remote Assignment for One Subject tutorial.',
    es: 'Gracias por completar el tutorial de tareas remotas para un sujeto.',
    fr: "Merci d'avoir terminé le tutoriel de la tâche à distance pour un sujet."
  },
  WELCOME: {
    en: 'Thanks for completing the Welcome tutorial. If you found it useful and want to check for other tutorials, click your profile icon at the bottom of the sidebar and choose Tutorial from the menu.',
    es: 'Gracias por completar el tutorial de bienvenida. Si le ha resultado útil y quiere saber si hay otros tutoriales, haga clic en el icono de su perfil en la parte inferior de la barra lateral y elija Tutorial en el menú.',
    fr: 'Merci d’avoir terminé le tutoriel d’accueil. Si vous l’avez trouvé utile et souhaitez savoir si d’autres tutoriels sont disponibles, cliquez sur l’icône de votre profil au bas de la barre latérale et choisissez Tutoriel dans le menu.'
  }
} as const satisfies { [K in WalkthroughName]: { [L in Language]: string } };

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

/** Where the card is drawn, as the viewport measures it. */
type CardPlacement = { x: number; y: number };

/**
 * The ancestor a step's target scrolls inside. An app page's content scrolls in the layout's own
 * scroller rather than the document's, and that is the element that has to move to bring a target
 * to where the card has room beside it.
 */
const scrollParentOf = (element: HTMLElement): Element => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return document.documentElement;
};

/**
 * Brings `target` to where the card fits on the side the step asks for. `scrollIntoView` alone
 * brings a target below the fold only just inside it, leaving no room under it for the card, which
 * the viewport then holds in by pushing it back over the very element the step is describing.
 */
const scrollTargetIntoView = ({
  cardHeight,
  position,
  target
}: {
  cardHeight: number;
  position: WalkthroughStepPosition;
  target: HTMLElement;
}) => {
  target.scrollIntoView({ block: 'nearest' });
  const rect = target.getBoundingClientRect();
  const room = cardHeight + POPOVER_TARGET_GAP + POPOVER_VIEWPORT_MARGIN;
  // Each arm decides where the target has to sit for its own side of it to have room, and the page
  // is only ever scrolled towards that: a target already clear of the card stays where the page has
  // it, and one too tall for both keeps its own top in view.
  const preferredTop = match(position)
    .with('bottom-center', 'bottom-left', 'bottom-right', () => {
      return Math.min(rect.top, window.innerHeight - room - rect.height);
    })
    .with('top-left', () => Math.max(rect.top, room))
    .otherwise(() => rect.top);
  const lowestTop = window.innerHeight - POPOVER_VIEWPORT_MARGIN - rect.height;
  const desiredTop = clamp(preferredTop, POPOVER_VIEWPORT_MARGIN, Math.max(POPOVER_VIEWPORT_MARGIN, lowestTop));
  scrollParentOf(target).scrollTop += rect.top - desiredTop;
};

type WalkthroughProps = {
  name: WalkthroughName;
  steps: WalkthroughStep[];
};

const Walkthrough = ({ name, steps: tutorialSteps }: WalkthroughProps) => {
  const setIsWalkthroughComplete = useAppStore((store) => store.setIsWalkthroughComplete);
  const endSession = useAppStore((store) => store.endSession);
  const startSession = useAppStore((store) => store.startSession);
  const { t } = useTranslation();
  const setActiveWalkthrough = useAppStore((store) => store.setActiveWalkthrough);
  const [index, setIndex] = useState(0);
  const [popoverPosition, setPopoverPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const targetRef = useRef<HTMLElement | null>(null);
  /** Held rather than measured through state: the step reads its target's place as soon as it is set. */
  const stageRef = useRef<HTMLDivElement | null>(null);
  /** The step being set up, so dismissing the walkthrough stops it as leaving the step would. */
  const stepRef = useRef(new AbortController());
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const forwardButtonRef = useRef<HTMLButtonElement | null>(null);
  const navigate = useNavigate();
  /**
   * False from the moment the tutorial is dismissed, although its card stays mounted while it fades
   * out. By then the tutorial has cleaned up after itself, so from here on it must not act again: the
   * card is inert, none of its clicks reach a control, and the window is no longer listened to. Being
   * inert is not enough by itself: a button that has just become so keeps focus until the next frame,
   * and Enter still clicks it.
   */
  const isPresent = useIsPresent();

  // Closed the same way the card's own dismissal closes it, so the example session never outlives
  // the walkthrough: a store left holding it disables the very menu item that starts a tutorial.
  useEventListener('resize', () => isPresent && handleClose());

  /**
   * A tutorial drives real screens, whose own controls take focus as they arrive: the remote
   * assignment page focuses its search bar, and the create dialog focuses its submit button, where
   * a keystroke meant for the card would send the example assignment to the API and be refused with
   * a 422. Everything outside the card is spotlit, overlaid or `inert` - none of it is the user's to
   * operate - so a key that activates a control is refused there and focus is handed back to the
   * card. Only those keys are refused: Escape and the rest still reach the page they are pressed on.
   */
  const refuseActivationOutsideCard = (event: KeyboardEvent) => {
    if (!isPresent || !ACTIVATION_KEYS.includes(event.key) || popoverRef.current!.contains(document.activeElement)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    forwardButtonRef.current?.focus({ preventScroll: true });
  };
  // Both halves of a press: Enter activates a control as it goes down, Space as it comes back up.
  useEventListener('keydown', refuseActivationOutsideCard, undefined, CAPTURE_PHASE);
  useEventListener('keyup', refuseActivationOutsideCard, undefined, CAPTURE_PHASE);

  /** Shown as well as linked on the closing card, so the user can also write it down. */
  const docsUrl = t(DOCS_URLS);
  /**
   * The tutorial's own steps, and the card it closes on: a step of its own rather than a postscript
   * to the last one, which has a screen of its own to talk about. It stays where that step left the
   * user, so finishing a tutorial navigates nowhere.
   */
  const steps: WalkthroughStep[] = [
    ...tutorialSteps,
    {
      content: (
        <p data-testid="walkthrough-completion">
          {t(COMPLETION_MESSAGES[name])}{' '}
          {t({
            en: 'For more information, refer to the official documentation:',
            es: 'Para más información, consulte la documentación oficial:',
            fr: 'Pour en savoir plus, consultez la documentation officielle :'
          })}{' '}
          <a className="font-medium underline" href={docsUrl} rel="noreferrer" target="_blank">
            {docsUrl}
          </a>
        </p>
      ),
      navigateOptions: tutorialSteps[tutorialSteps.length - 1]!.navigateOptions,
      title: t({
        en: 'Tutorial Complete',
        es: 'Tutorial completado',
        fr: 'Tutoriel terminé'
      })
    }
  ];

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

  /** The example and no other: a tutorial has no business ending a session the user has started. */
  const endExampleSession = () => {
    if (useAppStore.getState().currentSession === DEMO_SESSION) {
      endSession();
    }
  };

  // No index reset: the card stays mounted while it animates out, so a reset here would re-run the
  // first step's effect and navigate the user away from the page they closed the walkthrough on. A
  // walkthrough opened again is a new one, which starts at its first step.
  const handleClose = () => {
    // The card is still mounted while it animates out, so without this the step would go on
    // clicking, spotlighting and scrolling the page the user has just been handed back.
    stepRef.current.abort();
    endExampleSession();
    removeSpotlight();
    setActiveWalkthrough(null);
  };

  useLayoutEffect(() => {
    // Everything the step waits for stops where the step is left: a navigation that arrived late
    // would move a user who has closed the walkthrough, and a spotlight would land on a stale page.
    const controller = new AbortController();
    stepRef.current = controller;
    // Focus immediately, including while navigation or a missing target is still pending.
    forwardButtonRef.current?.focus({ preventScroll: true });
    if (currentStep.startsDemoSession) {
      startSession(DEMO_SESSION);
    }
    if (!isAtStepLocation(currentStep.navigateOptions)) {
      void navigate({
        search: currentStep.navigateOptions.search,
        to: currentStep.navigateOptions.to
      });
    }
    // Over the page's own content, so a drawn screen reads as the page itself rather than as a
    // picture laid over it. Written to the node, not held in state, so the drawing is in place
    // before the step measures what it points at inside it.
    const stage = stageRef.current;
    const content = document.querySelector('main');
    if (stage && content) {
      const { bottom, left, top, width } = content.getBoundingClientRect();
      // Clamped to the part of the page the user can see: `main` grows with its own content inside
      // the layout's scroll container, so on a page taller than the window a drawing centred in it
      // would be laid out below the fold, behind a stage that is fixed to the window regardless.
      const stageTop = Math.max(top, 0);
      Object.assign(stage.style, {
        height: `${Math.min(bottom, window.innerHeight) - stageTop}px`,
        left: `${left}px`,
        top: `${stageTop}px`,
        width: `${width}px`
      });
    }
    void (async function () {
      // After the navigation, so that a step arrived at from another page acts on its own page: the
      // controls it clicks are waited for, since that page may still be rendering.
      await currentStep.onBeforeQuery?.(controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      // Rendered unconditionally, and mounted for as long as this step is the current one, which the
      // abort check above has just established.
      const popover = popoverRef.current!;
      const popoverHeight = popover.clientHeight;
      const popoverWidth = popover.clientWidth;
      // A target near an edge would otherwise push the card, and its close button, off the screen.
      const holdInViewport = ({ x, y }: CardPlacement): CardPlacement => ({
        x: clamp(x, POPOVER_VIEWPORT_MARGIN, window.innerWidth - popoverWidth - POPOVER_VIEWPORT_MARGIN),
        y: clamp(y, POPOVER_VIEWPORT_MARGIN, window.innerHeight - popoverHeight - POPOVER_VIEWPORT_MARGIN)
      });
      const placeAt = (x: number, y: number) => {
        // Navigation and a dialog opened by this step may have moved focus since it began.
        forwardButtonRef.current?.focus({ preventScroll: true });
        setPopoverPosition(holdInViewport({ x, y }));
      };
      /**
       * Where a card goes when it points at nothing: the closing card, and a step whose target never
       * arrived, which still has something to say and would otherwise be left where the step before
       * it put it.
       */
      const centre = () => placeAt((window.innerWidth - popoverWidth) / 2, (window.innerHeight - popoverHeight) / 2);
      if (!currentStep.target) {
        centre();
        return;
      }
      const target = await waitForTarget(currentStep.target, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      if (!target) {
        console.error(`Failed to find element with query: ${currentStep.target}`);
        centre();
        return;
      }
      targetRef.current = target;
      target.setAttribute('data-spotlight', 'true');
      // Spotlighted is for looking at: the stylesheet takes the mouse away, and `inert` takes the
      // keyboard and assistive technology with it. Without it the create dialog this walkthrough
      // opens keeps focus on its own submit button, where Enter would send the example assignment.
      target.setAttribute('inert', '');
      // A target below the fold would otherwise be spotlighted where the user cannot see it, and one
      // at the very bottom of the page leaves the card nowhere to go but over it.
      scrollTargetIntoView({ cardHeight: popoverHeight, position: currentStep.position, target });
      const rect = target.getBoundingClientRect();
      const placementFor = (position: WalkthroughStepPosition): CardPlacement => {
        return match(position)
          .with('bottom-left', () => ({ x: rect.left, y: rect.bottom + POPOVER_TARGET_GAP }))
          .with('bottom-right', () => ({ x: rect.right - popoverWidth, y: rect.bottom + POPOVER_TARGET_GAP }))
          .with('bottom-center', () => ({
            x: mean([rect.left, rect.right]) - popoverWidth / 2,
            y: rect.bottom + POPOVER_TARGET_GAP
          }))
          .with('left-top', () => ({ x: rect.left - popoverWidth - POPOVER_TARGET_GAP, y: rect.top }))
          .with('right-top', () => ({ x: rect.right + POPOVER_TARGET_GAP, y: rect.top }))
          .with('top-left', () => ({ x: rect.left, y: rect.top - popoverHeight - POPOVER_TARGET_GAP }))
          .exhaustive();
      };
      /** Whether the card drawn at `placement` would cover any part of the element it points at. */
      const covers = ({ x, y }: CardPlacement) => {
        return x < rect.right && x + popoverWidth > rect.left && y < rect.bottom && y + popoverHeight > rect.top;
      };
      const preferred = holdInViewport(placementFor(currentStep.position));
      /**
       * Where else the card can go when the side the step asked for ends up over the target anyway,
       * which is what a page that cannot scroll - the sidebar, a target as tall as the viewport -
       * leaves it. Each keeps the edge the step aligned the card to and takes whichever side of the
       * target has the room, since the side the card was pushed off is the one that has none.
       */
      const otherSides: CardPlacement[] = [
        {
          x: preferred.x,
          y:
            window.innerHeight - rect.bottom >= popoverHeight + POPOVER_TARGET_GAP + POPOVER_VIEWPORT_MARGIN
              ? rect.bottom + POPOVER_TARGET_GAP
              : rect.top - popoverHeight - POPOVER_TARGET_GAP
        },
        {
          x:
            window.innerWidth - rect.right >= popoverWidth + POPOVER_TARGET_GAP + POPOVER_VIEWPORT_MARGIN
              ? rect.right + POPOVER_TARGET_GAP
              : rect.left - popoverWidth - POPOVER_TARGET_GAP,
          y: preferred.y
        }
      ];
      forwardButtonRef.current?.focus({ preventScroll: true });
      setPopoverPosition(
        covers(preferred)
          ? (otherSides.map(holdInViewport).find((placement) => !covers(placement)) ?? preferred)
          : preferred
      );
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
      {currentStep.stage && (
        // `inert` so no part of a drawn screen can be clicked, focused or read as a real control.
        <div inert className="bg-background fixed z-40 overflow-hidden" data-testid="walkthrough-stage" ref={stageRef}>
          {currentStep.stage}
        </div>
      )}
      <motion.div
        animate={{ opacity: 100, x: popoverPosition.x, y: popoverPosition.y }}
        // Over a dialog the step is describing, and clickable in spite of it: a modal dialog turns
        // off pointer events everywhere outside itself.
        className="pointer-events-auto fixed top-0 left-0 z-60"
        data-testid="walkthrough-card"
        exit={{ opacity: 0 }}
        inert={!isPresent}
        initial={{ opacity: 0, x: popoverPosition.x, y: popoverPosition.y }}
        ref={popoverRef}
        onClickCapture={isPresent ? undefined : (event) => event.stopPropagation()}
      >
        <Card className="max-w-md">
          <Card.Header className="pb-4">
            <Card.Title className="mr-4">{currentStep.title}</Card.Title>
            <Button
              aria-label={t({ en: 'Close Tutorial', es: 'Cerrar el tutorial', fr: 'Fermer le tutoriel' })}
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
          <Card.Content className="text-muted-foreground flex flex-col gap-3 text-sm">
            {currentStep.content}
          </Card.Content>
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
                onClick={() => {
                  if (currentStep.startsDemoSession) {
                    endExampleSession();
                  }
                  setIndex(index - 1);
                }}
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
              ref={forwardButtonRef}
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
  const shownWalkthrough = useShownWalkthrough();
  const isDesktop = useIsDesktop();
  const bulkRemoteAssignmentsSteps = useBulkRemoteAssignmentsWalkthroughSteps();
  const emailTemplatesSteps = useEmailTemplatesWalkthroughSteps();
  const manageGroupSteps = useManageGroupWalkthroughSteps();
  const remoteAssignmentSteps = useRemoteAssignmentWalkthroughSteps();
  const welcomeSteps = useWelcomeWalkthroughSteps();

  useEffect(() => {
    if (isDisclaimerAccepted && !isWalkthroughComplete && !(import.meta.env.DEV && config.dev.disableTutorial)) {
      setActiveWalkthrough('WELCOME');
    }
  }, [isDisclaimerAccepted, isWalkthroughComplete]);

  const ability = currentUser?.ability;
  const walkthroughs = availableWalkthroughs({
    canCreateRemoteAssignment:
      config.setup.isGatewayEnabled &&
      Boolean(ability?.can('create', 'Assignment')) &&
      Boolean(ability?.can('read', 'Assignment')),
    canManageGroup: Boolean(ability?.can('manage', 'Group')),
    canReadCurrentGroup: canReadCurrentGroup({ currentGroup, currentUser }),
    canReadSubjects: Boolean(ability?.can('read', 'Subject')),
    canStartSession: canStartSession({ currentGroup, currentUser }),
    hasGroup: currentGroup !== null,
    isBulkRemoteAssignmentsEnabled: Boolean(setupStateQuery.data.isBulkRemoteAssignmentsEnabled),
    isGroupEmailEnabled: Boolean(setupStateQuery.data.isMailEnabled) && config.setup.isGatewayEnabled
  });
  const steps: { [K in WalkthroughName]: WalkthroughStep[] } = {
    BULK_REMOTE_ASSIGNMENTS: bulkRemoteAssignmentsSteps,
    EMAIL_TEMPLATES: emailTemplatesSteps,
    MANAGE_GROUP: manageGroupSteps,
    REMOTE_ASSIGNMENT: remoteAssignmentSteps,
    WELCOME: welcomeSteps
  };

  return (
    <React.Fragment>
      {/* In the same place on a small screen as on any other. React does not match a page returned on its own
          with the same one among siblings if it is wrapped in a fragment, as the app's is, so it would mount
          a new page as the window crossed that width and lose whatever had been entered on the old one. */}
      {children}
      {isDesktop && (
        <WalkthroughPicker
          isOpen={activeWalkthrough === 'PICKER'}
          walkthroughs={walkthroughs}
          onDismiss={() => setActiveWalkthrough(null)}
          onSelect={setActiveWalkthrough}
        />
      )}
      <AnimatePresence>
        {/* Keyed, so a tutorial started after another is a new card that begins at its own first step,
            rather than the previous one's fiber reused with the step it was left on. */}
        {shownWalkthrough && (
          <Walkthrough key={shownWalkthrough} name={shownWalkthrough} steps={steps[shownWalkthrough]} />
        )}
      </AnimatePresence>
    </React.Fragment>
  );
};
