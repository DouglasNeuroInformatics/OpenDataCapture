import { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { BULK_ASSIGNMENT_MAX_SUBJECTS } from '@opendatacapture/schemas/assignment';

import { BulkEmailPreview } from '@/components/BulkEmailPreview';
import { BulkLinksPreview } from '@/components/BulkLinksPreview';
import { BulkReviewPreview } from '@/components/BulkReviewPreview';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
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
 * Does nothing where the wizard already holds a selection - a user who stepped back and returned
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
  const { data: setupState } = useSetupStateQuery();

  return useMemo<WalkthroughStep[]>(() => {
    return [
      {
        content: t({
          en: 'To create remote assignments for several subjects at once, open Group Actions in the sidebar, then Remote Assignments, and choose Create Assignments. This tutorial explains how to select subjects, choose their instruments and share the resulting links. You can also use Delete Assignments to remove assignments that are no longer needed, provided they are not complete.',
          es: 'Para crear tareas remotas para varios sujetos a la vez, abra Acciones del grupo en la barra lateral, luego Tareas remotas y elija Crear tareas. Este tutorial explica cómo seleccionar sujetos, elegir sus instrumentos y compartir los enlaces resultantes. También puede usar Eliminar tareas para quitar las que ya no necesite, siempre que no estén completadas.',
          fr: 'Pour créer des tâches à distance pour plusieurs sujets à la fois, ouvrez Actions de groupe dans la barre latérale, puis Tâches à distance, et choisissez Créer des tâches. Ce tutoriel explique comment sélectionner les sujets, choisir leurs instruments et partager les liens obtenus. Vous pouvez aussi utiliser Supprimer des tâches pour retirer celles dont vous n’avez plus besoin, à condition qu’elles ne soient pas terminées.'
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
          en: 'Creating a batch takes three steps: Subjects, Instruments and Review. First, choose who will receive assignments. Then choose what they will complete, and review the batch before creating it. You can select a completed step to go back and change your choices without losing what you have entered.',
          es: 'Crear un lote requiere tres pasos: Sujetos, Instrumentos y Revisión. Primero, elija quién recibirá las tareas. Después, elija qué completarán y revise el lote antes de crearlo. Puede seleccionar un paso completado para volver y cambiar sus opciones sin perder lo introducido.',
          fr: 'La création d’un lot comprend trois étapes : Sujets, Instruments et Révision. Choisissez d’abord qui recevra les tâches, puis les instruments à compléter, et vérifiez le lot avant de le créer. Vous pouvez sélectionner une étape terminée pour revenir modifier vos choix sans perdre ce que vous avez saisi.'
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
          en: 'You can choose subjects in three ways. Select Subjects lets you pick from your group’s list. Upload a File accepts CSV, TSV or XLSX files, and Paste Data accepts rows copied from a spreadsheet. If you upload or paste data, Confirm the Columns lets you match each column to a subject field before continuing.',
          es: 'Puede elegir sujetos de tres formas. Seleccionar sujetos permite elegir de la lista del grupo. Cargar un archivo acepta archivos CSV, TSV o XLSX, y Pegar datos acepta filas copiadas de una hoja de cálculo. Si carga o pega datos, Confirmar las columnas permite asociar cada columna con un campo del sujeto antes de continuar.',
          fr: 'Vous pouvez choisir les sujets de trois façons. Sélectionner des sujets permet de choisir dans la liste du groupe. Téléverser un fichier accepte les fichiers CSV, TSV ou XLSX, et Coller des données accepte des lignes copiées d’un tableur. Si vous téléversez ou collez des données, Confirmer les colonnes permet d’associer chaque colonne à un champ du sujet avant de continuer.'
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
          en: 'Select the checkbox beside each subject you want to include. You can search to narrow the list, or use the checkbox in the header to select all subjects matching your search.',
          es: 'Marque la casilla junto a cada sujeto que desee incluir. Puede buscar para reducir la lista o usar la casilla del encabezado para seleccionar todos los sujetos que coincidan con la búsqueda.',
          fr: 'Cochez la case à côté de chaque sujet à inclure. Vous pouvez rechercher pour réduire la liste, ou utiliser la case de l’en-tête pour sélectionner tous les sujets correspondant à votre recherche.'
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
      ...(setupState.isMailEnabled
        ? ([
            {
              content: t({
                en: 'After selecting your subjects, use Download Template to generate a file prefilled with their IDs. Add an email address beside each ID, then upload the completed file. You can also upload an existing template or file containing subject IDs and email addresses. Check the column matching, apply the addresses, and resolve any warnings about missing addresses or unmatched subjects. Uploading addresses does not send email: after creating the assignments, use Email All to send each subject their links.',
                es: 'Después de seleccionar los sujetos, use Descargar plantilla para generar un archivo con sus identificadores ya incluidos. Agregue una dirección de correo electrónico junto a cada identificador y cargue el archivo completado. También puede cargar una plantilla o un archivo existente que contenga identificadores de sujeto y direcciones de correo electrónico. Compruebe la correspondencia de las columnas, aplique las direcciones y resuelva los avisos sobre direcciones faltantes o sujetos sin coincidencia. Cargar direcciones no envía correos: después de crear las tareas, use Enviar todos para enviar a cada sujeto sus enlaces.',
                fr: 'Après avoir sélectionné vos sujets, utilisez Télécharger le modèle pour générer un fichier prérempli avec leurs identifiants. Ajoutez une adresse courriel à côté de chaque identifiant, puis téléversez le fichier rempli. Vous pouvez aussi téléverser un modèle ou un fichier existant contenant les identifiants des sujets et leurs adresses courriel. Vérifiez la correspondance des colonnes, appliquez les adresses et résolvez les avertissements concernant les adresses manquantes ou les sujets sans correspondance. Le téléversement des adresses n’envoie aucun courriel : après avoir créé les tâches, utilisez Tout envoyer pour transmettre à chaque sujet ses liens.'
              }),
              navigateOptions: WIZARD_PAGE,
              async onBeforeQuery(signal) {
                await showSubjectsStep(signal);
                await selectOneSubject(signal);
                await clickThrough({
                  clicks: ['[data-testid="email-list-upload-toggle"]'],
                  signal,
                  until: '[data-testid="email-list-download-template"]'
                });
              },
              position: 'right-top',
              target: '[data-testid="email-list-upload"]',
              title: t({
                en: 'Emails for Assignment Links',
                es: 'Correos para los enlaces de las tareas',
                fr: 'Courriels pour les liens des tâches'
              })
            }
          ] satisfies WalkthroughStep[])
        : []),
      {
        content: t({
          en: `When you have chosen your subjects, use Continue With Selected to move to Instruments. The button shows how many subjects you have selected. You can include up to ${BULK_ASSIGNMENT_MAX_SUBJECTS} subjects in one batch.`,
          es: `Cuando haya elegido los sujetos, use Continuar con la selección para pasar a Instrumentos. El botón muestra cuántos sujetos ha seleccionado. Puede incluir hasta ${BULK_ASSIGNMENT_MAX_SUBJECTS} sujetos en un lote.`,
          fr: `Lorsque vous avez choisi vos sujets, utilisez Continuer avec la sélection pour passer à Instruments. Le bouton indique le nombre de sujets sélectionnés. Vous pouvez inclure jusqu’à ${BULK_ASSIGNMENT_MAX_SUBJECTS} sujets dans un lot.`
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
          en: 'Choose an instrument and its expiry date, then use Add to include it in the batch. Repeat for each instrument you want to assign. Every selected subject receives an assignment for each instrument, so two subjects and one instrument produce two assignments. You can add each instrument only once to the batch.',
          es: 'Elija un instrumento y su fecha de vencimiento, y use Agregar para incluirlo en el lote. Repita para cada instrumento que desee asignar. Cada sujeto seleccionado recibe una tarea por instrumento, por lo que dos sujetos y un instrumento producen dos tareas. Solo puede agregar cada instrumento una vez al lote.',
          fr: 'Choisissez un instrument et sa date d’expiration, puis utilisez Ajouter pour l’inclure dans le lot. Répétez pour chaque instrument à attribuer. Chaque sujet sélectionné reçoit une tâche par instrument : deux sujets et un instrument produisent donc deux tâches. Vous ne pouvez ajouter chaque instrument qu’une seule fois au lot.'
        }),
        navigateOptions: WIZARD_PAGE,
        onBeforeQuery: showInstrumentsStep,
        position: 'bottom-left',
        target: '[data-testid="bulk-instrument-field"]',
        title: t({
          en: 'Choose Instruments',
          es: 'Elegir los instrumentos',
          fr: 'Choisir les instruments'
        })
      },
      {
        content: t({
          en: 'You can enter a Redirect URL if you want subjects to visit another page after completing an instrument. Use a full address starting with https://. The same address applies to every assignment in the batch. Leave it empty to show the usual completion page instead.',
          es: 'Puede introducir una URL de redirección si desea que los sujetos visiten otra página después de completar un instrumento. Use una dirección completa que comience por https://. La misma dirección se aplica a todas las tareas del lote. Déjela vacía para mostrar la página habitual de finalización.',
          fr: 'Vous pouvez saisir une URL de redirection pour diriger les sujets vers une autre page après avoir complété un instrument. Utilisez une adresse complète commençant par https://. La même adresse s’applique à toutes les tâches du lot. Laissez ce champ vide pour afficher la page habituelle de fin.'
        }),
        navigateOptions: WIZARD_PAGE,
        onBeforeQuery: showInstrumentsStep,
        // Beside the field rather than above it: the card is as tall as this step is long, and over
        // the field it would cover the very example the step is describing.
        position: 'right-top',
        target: '[data-testid="bulk-redirect-url-field"]',
        title: t({
          en: 'Redirect URL',
          es: 'URL de redirección',
          fr: 'URL de redirection'
        })
      },
      {
        content: t({
          en: 'The review step identifies unavailable subjects or instruments, and any outstanding assignments for the same instruments. Read each warning before continuing: you can skip unavailable subjects or explicitly allow duplicate assignments. If an instrument is unavailable, go back and change your instrument selection. Reviewing the batch does not create any assignments.',
          es: 'El paso de revisión identifica sujetos o instrumentos no disponibles y tareas pendientes para los mismos instrumentos. Lea cada aviso antes de continuar: puede omitir sujetos no disponibles o permitir explícitamente tareas duplicadas. Si un instrumento no está disponible, vuelva y cambie la selección de instrumentos. Revisar el lote no crea ninguna tarea.',
          fr: 'L’étape de révision repère les sujets ou instruments non disponibles et les tâches encore à compléter pour les mêmes instruments. Lisez chaque avertissement avant de continuer : vous pouvez ignorer les sujets non disponibles ou autoriser explicitement les doublons. Si un instrument n’est pas disponible, revenez modifier votre sélection d’instruments. La révision ne crée aucune tâche.'
        }),
        navigateOptions: LANDING_PAGE,
        position: 'right-top',
        stage: <BulkReviewPreview emphasis="checks" />,
        target: '[data-testid="bulk-review-preview-checks"]',
        title: t({
          en: 'Ready for Review',
          es: 'Listo para revisar',
          fr: 'Prêt pour la révision'
        })
      },
      {
        content: t({
          en: 'When you have checked the batch and addressed any warnings, use Create Assignments at the bottom of Review. This creates one assignment for each subject and instrument combination. You can still go back to change your choices before creating the batch. If you leave the wizard before creating it, your selections are discarded.',
          es: 'Cuando haya comprobado el lote y resuelto los avisos, use Crear las tareas al final de Revisión. Esto crea una tarea por cada combinación de sujeto e instrumento. Todavía puede volver para cambiar sus opciones antes de crear el lote. Si sale del asistente antes de crearlo, se descartan sus selecciones.',
          fr: 'Après avoir vérifié le lot et traité les avertissements, utilisez Créer les tâches au bas de Révision. Une tâche est créée pour chaque combinaison de sujet et d’instrument. Vous pouvez encore revenir modifier vos choix avant de créer le lot. Si vous quittez l’assistant avant de le créer, vos sélections sont perdues.'
        }),
        navigateOptions: LANDING_PAGE,
        position: 'right-top',
        stage: <BulkReviewPreview emphasis="create" />,
        target: '[data-testid="bulk-review-preview-create"]',
        title: t({
          en: 'Create Assignments',
          es: 'Crear las tareas',
          fr: 'Créer les tâches'
        })
      },
      {
        content: t({
          en: 'After creating the batch, you can share the links from the results table. Use Copy All Links to copy them together, or Download CSV to save them in a file.',
          es: 'Después de crear el lote, puede compartir los enlaces de la tabla de resultados. Use Copiar todos los enlaces para copiarlos juntos o Descargar el CSV para guardarlos en un archivo.',
          fr: 'Après avoir créé le lot, vous pouvez partager les liens du tableau des résultats. Utilisez Copier tous les liens pour les copier ensemble, ou Télécharger le CSV pour les enregistrer dans un fichier.'
        }),
        navigateOptions: LANDING_PAGE,
        position: 'right-top',
        stage: <BulkLinksPreview />,
        target: '[data-testid="bulk-links-preview-actions"]',
        title: t({
          en: 'Share Assignment Links',
          es: 'Compartir los enlaces de las tareas',
          fr: 'Partager les liens des tâches'
        })
      },
      ...(setupState.isMailEnabled
        ? ([
            {
              content: t({
                en: 'After creating the assignments, use Email All to send links to the subjects whose email addresses you supplied. The number on the button shows how many subjects will receive an email.',
                es: 'Después de crear las tareas, use Enviar todos para enviar los enlaces a los sujetos cuyas direcciones de correo electrónico indicó. El número del botón muestra cuántos sujetos recibirán un correo.',
                fr: 'Après avoir créé les tâches, utilisez Tout envoyer pour transmettre les liens aux sujets dont vous avez fourni les adresses courriel. Le nombre sur le bouton indique combien de sujets recevront un courriel.'
              }),
              navigateOptions: LANDING_PAGE,
              position: 'right-top',
              stage: <BulkLinksPreview />,
              target: '[data-testid="bulk-links-preview-email"]',
              title: t({
                en: 'Email All',
                es: 'Enviar todos',
                fr: 'Tout envoyer'
              })
            },
            {
              content: t({
                en: 'Choose the email language and, if your group has custom templates, the template to use. Select Email to send one message to each subject containing all their assignment links. If any messages fail, Retry Failed lets you try those recipients again without emailing subjects who already received their links.',
                es: 'Elija el idioma del correo y, si su grupo tiene plantillas personalizadas, la plantilla que desea usar. Seleccione Enviar para enviar a cada sujeto un mensaje con todos los enlaces de sus tareas. Si algún envío falla, Reintentar los fallidos permite volver a intentarlo para esos destinatarios sin enviar otro correo a quienes ya recibieron sus enlaces.',
                fr: 'Choisissez la langue du courriel et, si votre groupe possède des modèles personnalisés, le modèle à utiliser. Sélectionnez Envoyer pour transmettre à chaque sujet un message contenant tous les liens de ses tâches. Si certains envois échouent, Réessayer les échecs permet de réessayer pour ces destinataires sans renvoyer de courriel aux sujets qui ont déjà reçu leurs liens.'
              }),
              navigateOptions: LANDING_PAGE,
              position: 'right-top',
              stage: <BulkEmailPreview />,
              target: '[data-testid="bulk-email-preview"]',
              title: t({
                en: 'Send the Emails',
                es: 'Enviar los correos',
                fr: 'Envoyer les courriels'
              })
            }
          ] satisfies WalkthroughStep[])
        : [])
    ];
  }, [resolvedLanguage, setupState.isMailEnabled]);
}
