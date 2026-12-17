import { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { AssignmentPreview } from '@/components/AssignmentPreview';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useAppStore } from '@/store';
import {
  clickThrough,
  DEMO_SESSION,
  DEMO_START_SESSION_DATA,
  DEMO_SUBJECT_ID,
  dismissDialog
} from '@/utils/walkthrough';
import type { WalkthroughStep } from '@/utils/walkthrough';

/** The create dialog, which no URL opens: only a click on an instrument does. */
const CREATE_DIALOG = '[role="dialog"]';

/** The showcase numbers its list items, so the walkthrough can point at one without naming an instrument. */
const FIRST_INSTRUMENT = 'li[data-instrument-index="0"]';

/** The card inside that item carries the click which opens the dialog; the item itself carries none. */
const FIRST_INSTRUMENT_CARD = `${FIRST_INSTRUMENT} [data-testid^="instrument-card-"]`;

/** Creating one remote assignment, from the session it belongs to through to the link it produces. */
export function useRemoteAssignmentWalkthroughSteps(): WalkthroughStep[] {
  const startSession = useAppStore((store) => store.startSession);
  const { resolvedLanguage, t } = useTranslation();
  const { data: setupState } = useSetupStateQuery();

  return useMemo<WalkthroughStep[]>(() => {
    return [
      {
        content: t({
          en: 'To create a remote assignment for one subject, first choose Start Session in the sidebar. Identify the subject and start their session. The assignment will let them complete an instrument at home.',
          es: 'Para crear una tarea remota para un sujeto, primero elija Iniciar una sesión en la barra lateral. Identifique al sujeto e inicie su sesión. La tarea le permitirá completar un instrumento en casa.',
          fr: 'Pour créer une tâche à distance pour un sujet, choisissez d’abord Démarrer une session dans la barre latérale. Identifiez le sujet et démarrez sa session. La tâche lui permettra de compléter un instrument à la maison.'
        }),
        navigateOptions: {
          state: {
            initialValues: DEMO_START_SESSION_DATA
          },
          to: '/session/start-session'
        },
        position: 'bottom-left',
        target: 'button[data-nav-url="/session/start-session"]',
        title: t({
          en: 'Start With a Session',
          es: 'Comenzar con una sesión',
          fr: 'Commencer par une session'
        })
      },
      {
        content: t({
          en: 'Once the session has started, choose Remote Assignment in the sidebar. You can then browse the instruments your group can assign for completion at home.',
          es: 'Una vez iniciada la sesión, elija Tarea remota en la barra lateral. Podrá consultar los instrumentos que su grupo puede asignar para completar en casa.',
          fr: 'Une fois la session démarrée, choisissez Tâche à distance dans la barre latérale. Vous pouvez alors parcourir les instruments que votre groupe peut attribuer pour les compléter à la maison.'
        }),
        navigateOptions: {
          to: '/session/remote-assignment'
        },
        onBeforeNavigate() {
          startSession(DEMO_SESSION);
        },
        position: 'bottom-left',
        target: 'button[data-nav-url="/session/remote-assignment"]',
        title: t({
          en: 'Remote Assignment',
          es: 'Tarea remota',
          fr: 'Tâche à distance'
        })
      },
      {
        content: t({
          en: 'You can search for an instrument by its title or tags. Use the menus beside the search bar to filter the results by kind, tag or language.',
          es: 'Puede buscar un instrumento por su título o sus etiquetas. Use los menús junto a la barra de búsqueda para filtrar los resultados por tipo, etiqueta o idioma.',
          fr: 'Vous pouvez rechercher un instrument par son titre ou ses étiquettes. Utilisez les menus à côté de la barre de recherche pour filtrer les résultats par type, étiquette ou langue.'
        }),
        navigateOptions: {
          to: '/session/remote-assignment'
        },
        position: 'bottom-left',
        target: '[data-testid="instrument-search-bar"]',
        title: t({
          en: 'Find an Instrument',
          es: 'Buscar un instrumento',
          fr: 'Trouver un instrument'
        })
      },
      {
        content: t({
          en: 'To assign an instrument, select its card. This opens a form where you can set the expiry date and other options before creating the assignment.',
          es: 'Para asignar un instrumento, seleccione su tarjeta. Se abrirá un formulario donde podrá establecer la fecha de vencimiento y otras opciones antes de crear la tarea.',
          fr: 'Pour attribuer un instrument, sélectionnez sa fiche. Un formulaire vous permet alors de définir la date d’expiration et les autres options avant de créer la tâche.'
        }),
        navigateOptions: {
          to: '/session/remote-assignment'
        },
        onBeforeQuery() {
          // The step after this one opens the dialog on this same screen, and no navigation comes
          // between them to unmount it, so stepping back here would light this item underneath it.
          dismissDialog(CREATE_DIALOG);
        },
        position: 'bottom-left',
        target: FIRST_INSTRUMENT,
        title: t({
          en: 'Choose the Instrument',
          es: 'Elegir el instrumento',
          fr: "Choisir l'instrument"
        })
      },
      {
        content: t({
          en: "Set Expires At to the date when the link should stop working. You can also enter a Redirect URL to send the subject to another page after completion. If the instrument supports several languages, Language lets you choose which one the link opens in; by default, the link follows the subject's browser.",
          es: 'Establezca en Vence el la fecha en que el enlace debe dejar de funcionar. También puede introducir una URL de redirección para enviar al sujeto a otra página al terminar. Si el instrumento admite varios idiomas, Idioma permite elegir en cuál se abre el enlace; de forma predeterminada, se usa el idioma del navegador del sujeto.',
          fr: 'Indiquez dans Date d’expiration la date à laquelle le lien doit cesser de fonctionner. Vous pouvez aussi saisir une URL de redirection pour diriger le sujet vers une autre page après avoir terminé. Si l’instrument propose plusieurs langues, Langue permet de choisir celle dans laquelle le lien s’ouvre ; par défaut, il suit la langue du navigateur du sujet.'
        }),
        navigateOptions: {
          to: '/session/remote-assignment'
        },
        onBeforeQuery(signal) {
          return clickThrough({ clicks: [FIRST_INSTRUMENT_CARD], signal, until: CREATE_DIALOG });
        },
        // Beside the dialog rather than over it: the card is as tall as this step is long, and above
        // the dialog it is held inside the viewport by covering the fields the step is describing.
        position: 'left-top',
        target: CREATE_DIALOG,
        title: t({
          en: 'Create Remote Assignment',
          es: 'Crear tarea remota',
          fr: 'Créer une tâche à distance'
        })
      },
      {
        content: t({
          en: 'When you are ready, Submit creates the assignment and opens this panel. Copy the assignment link to share it with the subject, or let them scan the QR code with their device. Both open the same assignment. Close dismisses the panel without deleting the assignment. This example uses a sample link; the tutorial does not create an assignment.',
          es: 'Cuando esté listo, Enviar crea la tarea y abre este panel. Copie el enlace de la tarea para compartirlo con el sujeto o permita que escanee el código QR con su dispositivo. Ambos abren la misma tarea. Cerrar cierra el panel sin eliminar la tarea. Este ejemplo usa un enlace de muestra; el tutorial no crea ninguna tarea.',
          fr: 'Lorsque vous êtes prêt, Soumettre crée la tâche et ouvre ce panneau. Copiez le lien pour le partager avec le sujet, ou laissez-le scanner le code QR avec son appareil. Les deux ouvrent la même tâche. Fermer ferme le panneau sans supprimer la tâche. Cet exemple utilise un lien de démonstration ; le tutoriel ne crée aucune tâche.'
        }),
        navigateOptions: { to: '/session/remote-assignment' },
        onBeforeQuery() {
          dismissDialog(CREATE_DIALOG);
        },
        position: 'left-top',
        stage: <AssignmentPreview view="link" />,
        target: '[data-testid="assignment-preview"]',
        title: t({
          en: 'Share the Link or QR Code',
          es: 'Compartir el enlace o el código QR',
          fr: 'Partager le lien ou le code QR'
        })
      },
      ...(setupState.isMailEnabled
        ? ([
            {
              content: t({
                en: 'You can send the link directly from the email form below the QR code. Choose the email language and, if your group has custom templates, the template to use. Enter the subject’s email address, check it carefully, then select Email Assignment. The form reports whether the email was sent or failed. Sending an email does not change the language in which the assignment link opens.',
                es: 'Puede enviar el enlace directamente desde el formulario de correo debajo del código QR. Elija el idioma del correo y, si su grupo tiene plantillas personalizadas, la plantilla que desea usar. Introduzca la dirección del sujeto, compruébela y seleccione Enviar la tarea por correo. El formulario indica si el correo se envió o falló. Enviar un correo no cambia el idioma en que se abre el enlace de la tarea.',
                fr: 'Vous pouvez envoyer le lien directement depuis le formulaire de courriel sous le code QR. Choisissez la langue du courriel et, si votre groupe possède des modèles personnalisés, le modèle à utiliser. Saisissez l’adresse du sujet, vérifiez-la soigneusement, puis sélectionnez Envoyer par courriel. Le formulaire indique si le courriel a été envoyé ou si l’envoi a échoué. L’envoi d’un courriel ne change pas la langue dans laquelle le lien de la tâche s’ouvre.'
              }),
              navigateOptions: { to: '/session/remote-assignment' },
              position: 'left-top',
              stage: <AssignmentPreview view="email" />,
              target: '[data-testid="assignment-preview"]',
              title: t({
                en: 'Email the Assignment',
                es: 'Enviar la tarea por correo',
                fr: 'Envoyer la tâche par courriel'
              })
            },
            {
              content: t({
                en: 'If you choose a different email language from the one set for the assignment link, you may see this confirmation. Read both languages before continuing. Cancel returns to the email form so you can change your choice. Send Anyway sends the email in the selected language and keeps the assignment link’s original language.',
                es: 'Si elige un idioma para el correo distinto del establecido para el enlace de la tarea, puede aparecer esta confirmación. Revise ambos idiomas antes de continuar. Cancelar vuelve al formulario para que pueda cambiar su elección. Enviar de todos modos envía el correo en el idioma seleccionado y conserva el idioma original del enlace.',
                fr: 'Si vous choisissez une langue de courriel différente de celle définie pour le lien de la tâche, cette confirmation peut apparaître. Vérifiez les deux langues avant de continuer. Annuler revient au formulaire pour modifier votre choix. Envoyer quand même envoie le courriel dans la langue sélectionnée et conserve la langue d’origine du lien.'
              }),
              navigateOptions: { to: '/session/remote-assignment' },
              position: 'left-top',
              stage: <AssignmentPreview view="language" />,
              target: '[data-testid="assignment-preview"]',
              title: t({
                en: 'Check the Languages',
                es: 'Comprobar los idiomas',
                fr: 'Vérifier les langues'
              })
            }
          ] satisfies WalkthroughStep[])
        : []),
      {
        content: t({
          en: "You can find an assignment again in the Assignments tab on the subject's page. During a session, choose View Current Subject in the sidebar to open that page. At any other time, click on the Data Hub, then Subjects, and then the subject in the table. Open Assignments to view their links.",
          es: 'Puede volver a encontrar una tarea en la pestaña Tareas de la página del sujeto. Durante una sesión, elija Ver el sujeto actual en la barra lateral para abrir esa página. En cualquier otro momento, haga clic en Centro de datos, luego en Sujetos y luego en el sujeto en la tabla. Abra Tareas para consultar sus enlaces.',
          fr: 'Vous pouvez retrouver une tâche dans l’onglet Tâches de la page du sujet. Pendant une session, choisissez Voir le sujet actuel dans la barre latérale pour ouvrir cette page. À tout autre moment, cliquez sur Centre de données, puis sur Sujets, puis sur le sujet dans le tableau. Ouvrez Tâches pour consulter ses liens.'
        }),
        navigateOptions: {
          to: `/datahub/subjects/${DEMO_SUBJECT_ID}/assignments`
        },
        position: 'bottom-center',
        target: `a[data-nav-url="/datahub/subjects/${DEMO_SUBJECT_ID}/assignments"]`,
        title: t({
          en: 'Find the Link Again',
          es: 'Volver a encontrar el enlace',
          fr: 'Retrouver le lien'
        })
      },
      {
        content: t({
          en: 'You can check the status of each assignment in this table. Select a row to open its link and QR code. If the assignment is still outstanding, you can cancel it or, when email is configured, send the link to the subject.',
          es: 'Puede consultar el estado de cada tarea en esta tabla. Seleccione una fila para abrir su enlace y código QR. Si la tarea sigue pendiente, puede cancelarla o, cuando el correo electrónico está configurado, enviar el enlace al sujeto.',
          fr: 'Vous pouvez consulter le statut de chaque tâche dans ce tableau. Sélectionnez une ligne pour ouvrir son lien et son code QR. Si la tâche est encore à compléter, vous pouvez l’annuler ou, lorsque le courriel est configuré, envoyer le lien au sujet.'
        }),
        navigateOptions: {
          to: `/datahub/subjects/${DEMO_SUBJECT_ID}/assignments`
        },
        position: 'bottom-left',
        target: '[data-testid="data-table"]',
        title: t({
          en: 'Manage an Assignment',
          es: 'Gestionar una tarea',
          fr: 'Gérer une tâche'
        })
      },
      {
        content: t({
          en: 'Opening a row in Assignments shows its link and QR code again. For an outstanding assignment, Cancel stops the subject from completing it through that link. Completed, expired and cancelled assignments cannot be cancelled again. Resend Notification is currently unavailable; when email is enabled, use the email form to send the link instead.',
          es: 'Al abrir una fila en Tareas, vuelve a ver el enlace y el código QR. Para una tarea pendiente, Cancelar impide que el sujeto la complete mediante ese enlace. Las tareas completadas, vencidas o canceladas no se pueden volver a cancelar. Reenviar notificación no está disponible actualmente; cuando el correo está habilitado, use el formulario para enviar el enlace.',
          fr: 'Ouvrir une ligne dans Tâches affiche de nouveau son lien et son code QR. Pour une tâche à compléter, Annuler empêche le sujet de la compléter avec ce lien. Les tâches terminées, expirées ou annulées ne peuvent pas être annulées de nouveau. Renvoyer la notification est actuellement indisponible ; lorsque le courriel est activé, utilisez le formulaire pour envoyer le lien.'
        }),
        navigateOptions: { to: `/datahub/subjects/${DEMO_SUBJECT_ID}/assignments` },
        position: 'left-top',
        stage: <AssignmentPreview view="manage" />,
        target: '[data-testid="assignment-preview"]',
        title: t({
          en: 'Manage the Assignment Link',
          es: 'Gestionar el enlace de la tarea',
          fr: 'Gérer le lien de la tâche'
        })
      }
    ];
  }, [resolvedLanguage, setupState.isMailEnabled]);
}
