import { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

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

  return useMemo<WalkthroughStep[]>(() => {
    return [
      {
        content: t({
          en: 'A remote assignment belongs to one subject, so it begins with a session. Start Session is where that subject is identified.',
          es: 'Una tarea remota pertenece a un solo sujeto, por lo que comienza con una sesión. En Iniciar una sesión se identifica a ese sujeto.',
          fr: "Une tâche à distance appartient à un seul sujet : elle commence donc par une session. C'est dans Démarrer une session que ce sujet est identifié."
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
          en: 'With a session in progress, Remote Assignment lists every instrument your group may send to subjects at home.',
          es: 'Con una sesión en curso, Tarea remota muestra todos los instrumentos que su grupo puede enviar a los sujetos en casa.',
          fr: "Lorsqu'une session est en cours, Tâche à distance affiche tous les instruments que votre groupe peut envoyer aux sujets à la maison."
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
          en: 'The list is searched by title or tag, and the menus beside the search bar narrow it by kind, tag or language.',
          es: 'La lista se busca por título o etiqueta, y los menús junto a la barra de búsqueda la reducen por tipo, etiqueta o idioma.',
          fr: 'La liste se cherche par titre ou par étiquette, et les menus à côté de la barre de recherche la réduisent par type, étiquette ou langue.'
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
          en: 'Choosing an instrument here opens the dialog that creates the link.',
          es: 'Al elegir un instrumento aquí se abre el cuadro de diálogo que crea el enlace.',
          fr: 'Choisir un instrument ici ouvre la boîte de dialogue qui crée le lien.'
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
          en: "Expires At is the day the link stops working, and Redirect URL below it is optional. An instrument offered in more than one language also has a Language choice, which sets the language the link opens in; left alone, it follows the subject's own browser. Submit creates the assignment and opens a panel with the link, its QR code and, where mail is configured, a form that emails it to the subject.",
          es: 'Vence el es el día en que el enlace deja de funcionar, y URL de redirección, debajo, es opcional. Un instrumento ofrecido en más de un idioma tiene además una opción Idioma, que fija el idioma en que se abre el enlace; si no se cambia, sigue el navegador del propio sujeto. Enviar crea la tarea y abre un panel con el enlace, su código QR y, cuando el correo electrónico está configurado, un formulario para enviárselo al sujeto.',
          fr: "Date d'expiration est le jour où le lien cesse de fonctionner, et URL de redirection, en dessous, est facultative. Un instrument offert en plus d'une langue a aussi un choix Langue, qui fixe la langue dans laquelle le lien s'ouvre ; laissé tel quel, il suit le navigateur du sujet. Soumettre crée la tâche et ouvre un panneau contenant le lien, son code QR et, lorsque le courriel est configuré, un formulaire pour l'envoyer au sujet."
        }),
        navigateOptions: {
          to: '/session/remote-assignment'
        },
        onBeforeQuery(signal) {
          return clickThrough({ clicks: [FIRST_INSTRUMENT_CARD], signal, until: CREATE_DIALOG });
        },
        position: 'top-left',
        target: CREATE_DIALOG,
        title: t({
          en: 'Create Remote Assignment',
          es: 'Crear tarea remota',
          fr: 'Créer une tâche à distance'
        })
      },
      {
        content: t({
          en: "The link is never lost: every assignment a subject has is kept on the subject's own page, under this Assignments tab. Two routes lead back here. While a session is open, View Current Subject in the sidebar goes straight to that subject. At any other time it is Data Hub, then Subjects, then the subject in the list.",
          es: 'El enlace nunca se pierde: todas las tareas de un sujeto se conservan en la página del propio sujeto, en esta pestaña Tareas. Hay dos caminos de vuelta. Mientras una sesión está abierta, Ver el sujeto actual, en la barra lateral, lleva directamente a ese sujeto. En cualquier otro momento: Centro de datos, luego Sujetos y luego el sujeto en la lista.',
          fr: "Le lien n'est jamais perdu : toutes les tâches d'un sujet sont conservées sur la page du sujet, sous cet onglet Tâches. Deux chemins y ramènent. Tant qu'une session est ouverte, Voir le sujet actuel, dans la barre latérale, mène directement à ce sujet. À tout autre moment : Centre de données, puis Sujets, puis le sujet dans la liste."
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
          en: 'Every assignment a subject has is listed here with its status; the rows behind this card are examples, since the subject this tutorial borrows has none of its own. Any row reopens its assignment, with the link and the QR code, and one still marked Outstanding can also be emailed, where mail is configured, or cancelled.',
          es: 'Aquí se enumeran todas las tareas de un sujeto con su estado; las filas detrás de esta tarjeta son ejemplos, ya que el sujeto que toma prestado este tutorial no tiene ninguna. Cualquier fila vuelve a abrir su tarea, con el enlace y el código QR, y una que siga marcada como Pendiente también puede enviarse por correo electrónico, cuando está configurado, o cancelarse.',
          fr: "Toutes les tâches d'un sujet sont énumérées ici avec leur statut ; les lignes derrière cette carte sont des exemples, car le sujet emprunté par ce tutoriel n'en a aucune. Chaque ligne rouvre sa tâche, avec le lien et le code QR, et une tâche encore marquée À compléter peut aussi être envoyée par courriel, lorsque celui-ci est configuré, ou annulée."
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
      }
    ];
  }, [resolvedLanguage]);
}
