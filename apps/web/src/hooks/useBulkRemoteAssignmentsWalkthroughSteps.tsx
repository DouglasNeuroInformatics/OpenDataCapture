import React, { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { BULK_ASSIGNMENT_MAX_SUBJECTS } from '@opendatacapture/schemas/assignment';

import { BulkReviewPreview } from '@/components/BulkReviewPreview';
import { clickThrough, waitForTarget } from '@/utils/walkthrough';
import type { WalkthroughStep } from '@/utils/walkthrough';

/**
 * The page with nothing asked of it, which shows neither wizard. The tutorial starts and ends here
 * so that reaching the wizard mounts it afresh and leaving it throws its batch away: it holds the
 * batch in its own state, and a step acting on a batch the user had begun would commit their work.
 */
const LANDING_PAGE = { search: {}, to: '/group/remote-assignments' };

/** Every step between, on the same page in the mode that opens the creation wizard. */
const WIZARD_PAGE = { search: { mode: 'create' }, to: '/group/remote-assignments' };

const SOURCE_STEP = '[data-testid="bulk-source-step"]';
const TIMEPOINTS_STEP = '[data-testid="bulk-timepoints-step"]';

/** The two options the tutorial is about are nested two groups deep, and the sidebar starts closed. */
const GROUP_ACTIONS_NAV = '[data-testid="nav-group-group-actions"]';
const REMOTE_ASSIGNMENTS_NAV = '[data-testid="nav-group-remote-assignments"]';
const CREATE_ASSIGNMENTS_NAV = 'button[data-nav-url="/group/remote-assignments"]';
const SHUT_GROUP_ACTIONS = `${GROUP_ACTIONS_NAV} > button[aria-expanded="false"]`;

/** What the landing page renders and neither wizard does, so it says which page is on screen. */
const LANDING_SECTION = '[data-testid="remote-assignments-landing"]';

/**
 * Opens the sidebar down to Create Assignments and Delete Assignments, so the first step can show
 * them. Both waits are there because a step's page is navigated to without the navigation being
 * awaited: coming back to this step from the wizard, the sidebar still holds that page's open group
 * with its options already rendered, which is the state `clickThrough` reads as nothing left to do -
 * and the sidebar then shuts the group as the navigation lands, under a card saying the options are
 * on show. Waiting for the landing page, and for the shut group the sidebar leaves it in, is what
 * makes that guard read the page this step is on.
 */
const showNavOptions = async (signal: AbortSignal) => {
  await waitForTarget(LANDING_SECTION, signal);
  await waitForTarget(SHUT_GROUP_ACTIONS, signal);
  return clickThrough({
    clicks: [SHUT_GROUP_ACTIONS, `${REMOTE_ASSIGNMENTS_NAV} > button[aria-expanded="false"]`],
    signal,
    until: CREATE_ASSIGNMENTS_NAV
  });
};

/** Returns the wizard to its first screen, for a user who steps back to it from a later one. */
const showSubjectsStep = (signal: AbortSignal) => {
  return clickThrough({
    clicks: ['[data-testid="bulk-breadcrumb-SUBJECTS"]:not([disabled])'],
    signal,
    until: SOURCE_STEP
  });
};

const SELECTED_SUBJECT = '[data-testid^="bulk-select-subject-"][data-state="checked"]';
const UNSELECTED_SUBJECT = '[data-testid^="bulk-select-subject-"][data-state="unchecked"]';

/** Enabled only once a subject is selected, which is why the step before it makes the selection. */
const CONTINUE_WITH_SELECTED = '[data-testid="bulk-use-selected-subjects"]:not([disabled])';

/**
 * Selects one subject, which is the least a batch needs: the button that carries the batch forward is
 * disabled until something is selected, and it is that button the step after this one describes.
 * Does nothing where the wizard already holds a selection — a user who stepped back and returned
 * would otherwise watch the count climb by one each time.
 */
const selectOneSubject = (signal: AbortSignal) => {
  return clickThrough({ clicks: [UNSELECTED_SUBJECT], signal, until: SELECTED_SUBJECT });
};

/**
 * Carries the wizard to its second screen. Nothing is created: the batch is only sent once the user
 * confirms it at review. The selection is made here too, for a user who reached this step faster than
 * the step before it could select anything.
 */
const showInstrumentsStep = (signal: AbortSignal) => {
  const hasSelection = Boolean(document.querySelector(SELECTED_SUBJECT));
  return clickThrough({
    clicks: [...(hasSelection ? [] : [UNSELECTED_SUBJECT]), CONTINUE_WITH_SELECTED],
    signal,
    until: TIMEPOINTS_STEP
  });
};

/** Creating a batch of remote assignments: where the subjects come from, and what each one is sent. */
export function useBulkRemoteAssignmentsWalkthroughSteps(): WalkthroughStep[] {
  const { resolvedLanguage, t } = useTranslation();

  return useMemo<WalkthroughStep[]>(() => {
    return [
      {
        content: t({
          en: 'Anything that applies to a whole group lives under Group Actions in the sidebar, and Remote Assignments inside it holds the two choices now on show. Create Assignments opens the wizard that builds a batch of links; Delete Assignments removes links that are still outstanding or have expired.',
          es: 'Todo lo que se aplica a un grupo entero está en Acciones del grupo, en la barra lateral, y Tareas remotas, dentro de él, contiene las dos opciones que ahora están a la vista. Crear tareas abre el asistente que genera un lote de enlaces; Eliminar tareas quita los enlaces pendientes o ya expirados.',
          fr: "Tout ce qui s'applique à un groupe entier se trouve sous Actions de groupe, dans la barre latérale, et Tâches à distance, à l'intérieur, contient les deux choix maintenant affichés. Créer des tâches ouvre l'assistant qui produit un lot de liens ; Supprimer des tâches retire les liens à compléter ou déjà expirés."
        }),
        navigateOptions: LANDING_PAGE,
        onBeforeQuery: showNavOptions,
        position: 'bottom-left',
        target: GROUP_ACTIONS_NAV,
        title: t({
          en: 'Group Actions',
          es: 'Acciones del grupo',
          fr: 'Actions de groupe'
        })
      },
      {
        content: t({
          en: 'The wizard runs Subjects, then Instruments, then Review. A step already finished can be returned to from here, and nothing entered is lost on the way back.',
          es: 'El asistente recorre Sujetos, luego Instrumentos y luego Revisión. Desde aquí puede volver a un paso ya completado, sin perder nada de lo introducido.',
          fr: "L'assistant passe par Sujets, puis Instruments, puis Révision. Vous pouvez revenir d'ici à une étape déjà terminée, sans rien perdre de ce qui a été saisi."
        }),
        navigateOptions: WIZARD_PAGE,
        position: 'bottom-center',
        target: '[data-testid="bulk-breadcrumbs"]',
        title: t({
          en: 'Three Steps',
          es: 'Tres pasos',
          fr: 'Trois étapes'
        })
      },
      {
        content: t({
          en: "Select Subjects takes this group's own list, Upload a File takes a CSV, TSV or XLSX, and Paste Data takes rows out of a spreadsheet. A file or a pasted block adds a screen inside Subjects, Confirm the Columns, where its columns are matched to subject fields.",
          es: 'Seleccionar sujetos toma la lista de este grupo, Cargar un archivo toma un CSV, TSV o XLSX, y Pegar datos toma filas de una hoja de cálculo. Un archivo o un bloque pegado agrega una pantalla dentro de Sujetos, Confirmar las columnas, donde sus columnas se corresponden con los campos del sujeto.',
          fr: "Sélectionner des sujets prend la liste de ce groupe, Téléverser un fichier prend un CSV, TSV ou XLSX, et Coller des données prend des lignes d'un tableur. Un fichier ou un bloc collé ajoute un écran au sein de Sujets, Confirmer les colonnes, où ses colonnes sont associées aux champs du sujet."
        }),
        navigateOptions: WIZARD_PAGE,
        onBeforeQuery: showSubjectsStep,
        position: 'bottom-left',
        target: '[data-testid="bulk-source-mode"]',
        title: t({
          en: 'Where the Subjects Come From',
          es: 'De dónde vienen los sujetos',
          fr: "D'où viennent les sujets"
        })
      },
      {
        content: t({
          en: 'Every subject the batch is for is selected here. The search narrows the list, and the box in the header selects everything the search leaves showing. Where mail is configured, each row also takes the address its link is sent to; for a long batch, Emails for Assignment Links, below the table, is quicker — it downloads a template listing the selected subject IDs and reads the addresses back from the filled-in file.',
          es: 'Aquí se seleccionan todos los sujetos del lote. La búsqueda reduce la lista, y la casilla del encabezado selecciona todo lo que la búsqueda deja a la vista. Cuando el correo electrónico está configurado, cada fila también admite la dirección a la que se envía su enlace; para un lote largo, Correos para los enlaces de las tareas, debajo de la tabla, es más rápido: descarga una plantilla con los identificadores seleccionados y lee las direcciones del archivo completado.',
          fr: "Chaque sujet visé par le lot est sélectionné ici. La recherche réduit la liste, et la case de l'en-tête sélectionne tout ce que la recherche laisse afficher. Lorsque le courriel est configuré, chaque ligne accepte aussi l'adresse à laquelle son lien est envoyé ; pour un long lot, Courriels pour les liens des tâches, sous le tableau, va plus vite : il télécharge un modèle listant les identifiants sélectionnés et relit les adresses du fichier rempli."
        }),
        navigateOptions: WIZARD_PAGE,
        onBeforeQuery: showSubjectsStep,
        position: 'bottom-left',
        target: '[data-testid="bulk-subject-picker"]',
        title: t({
          en: 'Choose Subjects',
          es: 'Elegir los sujetos',
          fr: 'Choisir les sujets'
        })
      },
      {
        content: t({
          en: `Continue With Selected carries the batch to Instruments. The number in the button is how many subjects it covers, up to ${BULK_ASSIGNMENT_MAX_SUBJECTS}.`,
          es: `Continuar con la selección lleva el lote a Instrumentos. El número que aparece en el botón es la cantidad de sujetos que abarca, hasta ${BULK_ASSIGNMENT_MAX_SUBJECTS}.`,
          fr: `Continuer avec la sélection emmène le lot vers Instruments. Le nombre dans le bouton indique combien de sujets il couvre, jusqu'à ${BULK_ASSIGNMENT_MAX_SUBJECTS}.`
        }),
        navigateOptions: WIZARD_PAGE,
        async onBeforeQuery(signal) {
          await showSubjectsStep(signal);
          await selectOneSubject(signal);
        },
        position: 'top-left',
        target: '[data-testid="bulk-use-selected-subjects"]',
        title: t({
          en: 'Continue With Selected',
          es: 'Continuar con la selección',
          fr: 'Continuer avec la sélection'
        })
      },
      {
        content: t({
          en: 'An instrument and the day its links expire go in at the top, and Add puts them in the list below. Each line in that list becomes one assignment for every subject chosen earlier, so two subjects and one instrument make two. An instrument already in the list is no longer offered, because one subject cannot hold two assignments for the same instrument at once.',
          es: 'Arriba se eligen un instrumento y el día en que vencen sus enlaces, y Agregar los pone en la lista de abajo. Cada línea de esa lista se convierte en una tarea para cada sujeto elegido antes, así que dos sujetos y un instrumento dan dos. Un instrumento que ya está en la lista deja de ofrecerse, porque un sujeto no puede tener dos tareas del mismo instrumento a la vez.',
          fr: "Un instrument et le jour où ses liens expirent se choisissent en haut, et Ajouter les place dans la liste en dessous. Chaque ligne de cette liste devient une tâche pour chaque sujet choisi plus tôt : deux sujets et un instrument donnent donc deux tâches. Un instrument déjà dans la liste n'est plus proposé, car un sujet ne peut pas avoir deux tâches pour le même instrument à la fois."
        }),
        navigateOptions: WIZARD_PAGE,
        onBeforeQuery: showInstrumentsStep,
        position: 'bottom-left',
        target: '[data-testid="bulk-instrument-select"]',
        title: t({
          en: 'Choose Instruments',
          es: 'Elegir los instrumentos',
          fr: 'Choisir les instruments'
        })
      },
      {
        content: t({
          en: 'One address for the whole batch: where it is filled in, every assignment in the batch sends its subject to the same page.',
          es: 'Una sola dirección para todo el lote: cuando se completa, cada tarea del lote envía al sujeto a la misma página.',
          fr: "Une seule adresse pour tout le lot : lorsqu'elle est remplie, chaque tâche du lot envoie le sujet vers la même page."
        }),
        navigateOptions: WIZARD_PAGE,
        onBeforeQuery: showInstrumentsStep,
        position: 'top-left',
        target: '[data-testid="bulk-redirect-url-input"]',
        title: t({
          en: 'Redirect URL',
          es: 'URL de redirección',
          fr: 'URL de redirection'
        })
      },
      {
        content: (
          <React.Fragment>
            <p>
              {t({
                en: 'Review turns on once an instrument is in the list and the Redirect URL, if there is one, is a valid https address. It creates nothing — it asks the server first what the batch would run into: subjects not available in this group, instruments this group cannot assign, and instruments a subject already has outstanding. Each of those comes with a box that carries on regardless, ringed in the picture below.',
                es: 'Revisar se activa cuando hay un instrumento en la lista y la URL de redirección, si se indicó, es una dirección https válida. No crea nada: primero pregunta al servidor con qué tropezaría el lote — los sujetos que no están disponibles en este grupo, los instrumentos que este grupo no puede asignar y los instrumentos que un sujeto ya tiene pendientes. Cada aviso viene con una casilla para continuar de todos modos, rodeada en la imagen de abajo.',
                fr: "Réviser s'active dès qu'un instrument est dans la liste et que l'URL de redirection, s'il y en a une, est une adresse https valide. Cette étape ne crée rien : elle demande d'abord au serveur ce que le lot rencontrerait — les sujets non disponibles dans ce groupe, les instruments que ce groupe ne peut pas attribuer et ceux qu'un sujet a déjà en cours. Chaque avis est accompagné d'une case pour continuer malgré tout, encadrée sur l'image ci-dessous."
              })}
            </p>
            <BulkReviewPreview emphasis="checks" />
          </React.Fragment>
        ),
        navigateOptions: WIZARD_PAGE,
        onBeforeQuery: showInstrumentsStep,
        position: 'top-left',
        target: '[data-testid="bulk-confirm-timepoints"]',
        title: t({
          en: 'Ready for Review',
          es: 'Listo para revisar',
          fr: 'Prêt pour la révision'
        })
      },
      {
        content: (
          <React.Fragment>
            <p>
              {t({
                en: 'Review is the wizard’s third step, and Create Assignments at the foot of it is the one moment anything is created: one assignment per subject per instrument, all at once. Nothing is written until it is pressed, and leaving the wizard before that throws the batch away — which is why this tutorial draws the screen rather than opening it.',
                es: 'Revisión es el tercer paso del asistente, y Crear las tareas, al pie, es el único momento en que se crea algo: una tarea por sujeto y por instrumento, todas a la vez. No se escribe nada hasta que se pulsa, y salir del asistente antes de eso descarta el lote; por eso este tutorial dibuja la pantalla en lugar de abrirla.',
                fr: "Révision est la troisième étape de l'assistant, et Créer les tâches, en bas, est le seul moment où quelque chose est créé : une tâche par sujet et par instrument, toutes en même temps. Rien n'est écrit avant qu'il ne soit pressé, et quitter l'assistant avant cela jette le lot ; c'est pourquoi ce tutoriel dessine l'écran plutôt que de l'ouvrir."
              })}
            </p>
            <BulkReviewPreview emphasis="create" />
          </React.Fragment>
        ),
        navigateOptions: WIZARD_PAGE,
        onBeforeQuery: showInstrumentsStep,
        position: 'bottom-center',
        target: '[data-testid="bulk-breadcrumb-REVIEW"]',
        title: t({
          en: 'Create Assignments',
          es: 'Crear las tareas',
          fr: 'Créer les tâches'
        })
      },
      {
        content: t({
          en: 'The screen that follows Create Assignments holds one link per subject, with Copy All Links and Download CSV to hand them on, Email All where mail is configured and the subjects were given addresses, and Create More to begin another batch. This tutorial created nothing and left no batch behind.',
          es: 'La pantalla que sigue a Crear las tareas contiene un enlace por sujeto, con Copiar todos los enlaces y Descargar el CSV para entregarlos, Enviar todos cuando el correo electrónico está configurado y los sujetos tienen dirección, y Crear más para empezar otro lote. Este tutorial no creó nada ni dejó ningún lote a medias.',
          fr: "L'écran qui suit Créer les tâches contient un lien par sujet, avec Copier tous les liens et Télécharger le CSV pour les transmettre, Tout envoyer lorsque le courriel est configuré et que les sujets ont une adresse, et En créer d'autres pour commencer un autre lot. Ce tutoriel n'a rien créé et n'a laissé aucun lot en suspens."
        }),
        navigateOptions: LANDING_PAGE,
        position: 'bottom-center',
        target: '[data-testid="remote-assignments-create"]',
        title: t({
          en: 'The Links Afterwards',
          es: 'Los enlaces después',
          fr: 'Les liens ensuite'
        })
      }
    ];
  }, [resolvedLanguage]);
}
