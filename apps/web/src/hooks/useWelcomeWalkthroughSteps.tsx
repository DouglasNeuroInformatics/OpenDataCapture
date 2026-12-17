import { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { config } from '@/config';
import { useAppStore } from '@/store';
import { DEMO_SESSION, DEMO_START_SESSION_DATA, DEMO_SUBJECT_ID } from '@/utils/walkthrough';
import type { WalkthroughStep } from '@/utils/walkthrough';

/** A tour of the platform, shown once at a user's first sign-in and from the tutorial menu after that. */
export function useWelcomeWalkthroughSteps(): WalkthroughStep[] {
  const startSession = useAppStore((store) => store.startSession);
  const { resolvedLanguage, t } = useTranslation();

  return useMemo<WalkthroughStep[]>(() => {
    return [
      {
        content: (
          <p>
            {t({
              en: 'This tutorial provides a brief overview of how to use Open Data Capture.',
              es: 'Este tutorial ofrece una breve introducción al uso de Open Data Capture.',
              fr: "Ce tutoriel donne un bref aperçu de l'utilisation de la plateforme Open Data Capture."
            })}{' '}
            <span className="font-bold">
              {t({
                en: 'Complete it before asking any questions about the platform.',
                es: 'Complételo antes de hacer cualquier pregunta sobre la plataforma.',
                fr: 'Complétez-le avant de poser des questions sur la plateforme.'
              })}
            </span>{' '}
            {t({
              en: 'After completing the tutorial, this popup will no longer appear when you sign in to Open Data Capture.',
              es: 'Una vez completado el tutorial, esta ventana dejará de aparecer al iniciar sesión en Open Data Capture.',
              fr: "Après avoir suivi le tutoriel, cette fenêtre ne s'affichera plus lorsque vous vous connecterez à la plateforme."
            })}
          </p>
        ),
        navigateOptions: {
          to: '/dashboard'
        },
        position: 'bottom-left',
        target: '#sidebar-branding-container',
        title: t({
          en: 'Welcome to Open Data Capture 👋',
          es: 'Le damos la bienvenida a Open Data Capture 👋',
          fr: 'Bienvenue sur Open Data Capture 👋'
        })
      },
      {
        content: (
          <p>
            {t({
              en: 'On this page, you can see an overview of the data collected by your group.',
              es: 'En esta página puede ver un resumen de los datos recopilados por su grupo.',
              fr: 'Sur cette page, vous pouvez voir un aperçu des données collectées par votre groupe.'
            })}
          </p>
        ),
        navigateOptions: {
          to: '/dashboard'
        },
        position: 'bottom-left',
        target: 'button[data-nav-url="/dashboard"]',
        title: t({
          en: 'Dashboard',
          es: 'Panel de control',
          fr: 'Tableau de bord'
        })
      },
      {
        content: (
          <p>
            {t({
              en: 'On this page, you can view and export the data your group has collected.',
              es: 'En esta página puede consultar y exportar los datos que ha recopilado su grupo.',
              fr: 'Sur cette page, vous pouvez visualiser et exporter les données collectées par votre groupe.'
            })}
          </p>
        ),
        navigateOptions: {
          to: '/datahub/subjects'
        },
        position: 'bottom-left',
        target: 'button[data-nav-url="/datahub/subjects"]',
        title: t({
          en: 'Data Hub',
          es: 'Centro de datos',
          fr: 'Centre de données'
        })
      },
      {
        content: (
          <p>
            {t({
              en: 'The listing is searched from here, by subject ID, so a long list narrows to the one subject wanted.',
              es: 'Desde aquí se busca en el listado, por identificador de sujeto, de modo que una lista larga se reduce al sujeto buscado.',
              fr: "La liste se cherche à partir d'ici, par identifiant de sujet, afin qu'une longue liste se réduise au sujet voulu."
            })}
          </p>
        ),
        navigateOptions: {
          to: '/datahub/subjects'
        },
        position: 'bottom-left',
        target: '[data-testid="data-table-search-bar"]',
        title: t({
          en: 'Subject Search Bar',
          es: 'Barra de búsqueda de sujetos',
          fr: 'Barre de recherche de sujets'
        })
      },
      {
        content: (
          <p>
            {t({
              en: 'Subject Lookup opens a dialog instead, for a subject sought by their identifying information rather than by their ID.',
              es: 'Buscar sujeto abre, en cambio, un cuadro de diálogo para buscar a un sujeto por sus datos de identificación en lugar de por su identificador.',
              fr: "Trouver un sujet ouvre plutôt une boîte de dialogue, pour chercher un sujet par ses données d'identification plutôt que par son identifiant."
            })}
          </p>
        ),
        navigateOptions: {
          to: '/datahub/subjects'
        },
        position: 'bottom-left',
        target: '[data-spotlight-type="subject-lookup-search-button"]',
        title: t({
          en: 'Subject Lookup',
          es: 'Buscar sujeto',
          fr: 'Trouver un sujet'
        })
      },
      {
        content: t({
          en: 'Here, you can export all your data in various formats.',
          es: 'Aquí puede exportar todos sus datos en varios formatos.',
          fr: 'Ici, vous pouvez exporter toutes vos données dans différents formats.'
        }),
        navigateOptions: {
          to: '/datahub/subjects'
        },
        position: 'bottom-right',
        target: '[data-spotlight-type="export-data-dropdown"]',
        title: t({
          en: 'Bulk Data Export',
          es: 'Exportación masiva de datos',
          fr: 'Exportation de toutes les données'
        })
      },
      {
        content: t({
          en: 'On this page, you can start a new session for a subject. Various options are available based on the identification method you choose and the type of session.',
          es: 'En esta página puede iniciar una nueva sesión para un sujeto. Hay varias opciones disponibles según el método de identificación que elija y el tipo de sesión.',
          fr: "Sur cette page, vous pouvez démarrer une nouvelle session pour un sujet. Différentes options sont disponibles en fonction de la méthode d'identification choisie et du type de session."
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
          en: 'Start Session',
          es: 'Iniciar una sesión',
          fr: 'Démarrer une session'
        })
      },
      {
        content: t({
          en: "You can start a session with a custom ID or let the system create one using the subject's personal information. If you choose the auto-generate option, the ID is created in your browser, so the subject's first and last names are never sent to our server.",
          es: 'Puede iniciar una sesión con un identificador personalizado o dejar que el sistema cree uno a partir de los datos personales del sujeto. Si elige la opción de generación automática, el identificador se crea en su navegador, de modo que el nombre y el apellido del sujeto nunca se envían a nuestro servidor.',
          fr: "Vous pouvez démarrer une session avec un identifiant personnalisé ou laisser le système en créer un à l'aide des informations personnelles du sujet. Si vous choisissez l'option de génération automatique, l'identifiant est créé dans votre navigateur, de sorte que les nom et prénom du sujet ne sont jamais envoyés à notre serveur."
        }),
        navigateOptions: {
          to: '/session/start-session'
        },
        position: 'bottom-left',
        target: 'div[data-field-group="subjectIdentificationMethod"]',
        title: t({
          en: 'Identification Method',
          es: 'Método de identificación',
          fr: "Méthode d'identification"
        })
      },
      {
        content: t({
          en: 'You can use any ID you like; your group name will automatically be appended to ensure it is unique.',
          es: 'Puede usar el identificador que prefiera; el nombre de su grupo se añadirá automáticamente para garantizar que sea único.',
          fr: "Vous pouvez utiliser l'identifiant de votre choix ; le nom de votre groupe sera automatiquement ajouté pour garantir son unicité."
        }),
        navigateOptions: {
          to: '/session/start-session'
        },
        position: 'bottom-left',
        target: 'div[data-field-group="subjectId"]',
        title: t({
          en: 'Identifier',
          es: 'Identificador',
          fr: 'Identifiant'
        })
      },
      {
        content: t({
          en: 'You can choose either an in-person session (the default) or a retrospective session to enter data previously collected using a different system.',
          es: 'Puede elegir una sesión en persona (la opción predeterminada) o una sesión retrospectiva para introducir datos recopilados previamente con otro sistema.',
          fr: "Vous pouvez choisir une session en personne (par défaut) ou une session rétrospective pour saisir des données précédemment collectées à l'aide d'un autre système."
        }),
        navigateOptions: {
          to: '/session/start-session'
        },
        position: 'top-left',
        target: 'div[data-field-group="sessionType"]',
        title: t({
          en: 'Type of Assessment',
          es: 'Tipo de evaluación',
          fr: "Type d'évaluation"
        })
      },
      {
        content: t({
          en: 'Here, you can see the current session in progress.',
          es: 'Aquí puede ver la sesión que está en curso.',
          fr: 'Ici, vous pouvez voir la session en cours.'
        }),
        navigateOptions: {
          to: '/session/start-session'
        },
        onBeforeNavigate() {
          startSession(DEMO_SESSION);
        },
        position: 'top-left',
        target: '#current-session-card',
        title: t({
          en: 'Session in Progress',
          es: 'Sesión en curso',
          fr: 'Session en cours'
        })
      },
      {
        content: t({
          en: 'On this page, you can select the instrument you want to administer.',
          es: 'En esta página puede seleccionar el instrumento que desea administrar.',
          fr: "Sur cette page, vous pouvez sélectionner l'instrument que vous souhaitez administrer."
        }),
        navigateOptions: {
          state: {
            initialValues: DEMO_START_SESSION_DATA
          },
          to: '/instruments/accessible-instruments'
        },
        position: 'bottom-left',
        target: 'button[data-nav-url="/instruments/accessible-instruments"]',
        title: t({
          en: 'Administer Instrument',
          es: 'Administrar instrumento',
          fr: 'Administrer un instrument'
        })
      },
      {
        content: t({
          en: 'On this page, you can view the data for the subject of the current session. To access data for other subjects, use Subject Lookup on the Data Hub page.',
          es: 'En esta página puede consultar los datos del sujeto de la sesión actual. Para acceder a los datos de otros sujetos, use Buscar sujeto en la página Centro de datos.',
          fr: "Sur cette page, vous pouvez consulter les données du sujet pour lequel la session est en cours. Pour accéder aux données d'autres sujets, utilisez Trouver un sujet sur la page Centre de données."
        }),
        navigateOptions: {
          to: `/datahub/subjects/${DEMO_SUBJECT_ID}/table`
        },
        position: 'bottom-left',
        target: `button[data-nav-url="/datahub/subjects/${DEMO_SUBJECT_ID}/table"]`,
        title: t({
          en: 'View Current Subject',
          es: 'Ver el sujeto actual',
          fr: 'Voir le sujet actuel'
        })
      },
      {
        content: t({
          en: 'Here, you can view the records this subject has completed for a given instrument.',
          es: 'Aquí puede consultar los registros que este sujeto ha completado para un instrumento determinado.',
          fr: 'Ici, vous pouvez voir les enregistrements que ce sujet a complétés pour un instrument donné.'
        }),
        navigateOptions: {
          to: `/datahub/subjects/${DEMO_SUBJECT_ID}/table`
        },
        position: 'bottom-center',
        target: `a[data-nav-url="/datahub/subjects/${DEMO_SUBJECT_ID}/table"]`,
        title: t({
          en: 'Table',
          es: 'Tabla',
          fr: 'Tableau'
        })
      },
      {
        content: t({
          en: 'Here, you can export the data in the table to CSV or JSON format.',
          es: 'Aquí puede exportar los datos de la tabla en formato CSV o JSON.',
          fr: 'Ici, vous pouvez exporter les données du tableau au format CSV ou JSON.'
        }),
        navigateOptions: {
          to: `/datahub/subjects/${DEMO_SUBJECT_ID}/table`
        },
        position: 'bottom-right',
        target: 'div[data-spotlight-type="export-data-dropdown"]',
        title: t({
          en: 'Data Export',
          es: 'Exportación de datos',
          fr: 'Exportation des données du tableau'
        })
      },
      {
        content: t({
          en: 'Here, you can create custom graphs to visualize longitudinal data for a given subject.',
          es: 'Aquí puede crear gráficos personalizados para visualizar los datos longitudinales de un sujeto determinado.',
          fr: "Ici, vous pouvez créer des graphiques personnalisés pour visualiser les données longitudinales d'un sujet donné."
        }),
        navigateOptions: {
          to: `/datahub/subjects/${DEMO_SUBJECT_ID}/graph`
        },
        position: 'bottom-right',
        target: `a[data-nav-url="/datahub/subjects/${DEMO_SUBJECT_ID}/graph"]`,
        title: t({
          en: 'Graph',
          es: 'Gráfico',
          fr: 'Graphique'
        })
      },
      ...(config.setup.isGatewayEnabled
        ? [
            {
              content: t({
                en: 'Here, you can create and view assignments, which are instruments for a subject to complete at home.',
                es: 'Aquí puede crear y consultar las tareas, que son instrumentos que el sujeto completa en casa.',
                fr: 'Ici, vous pouvez créer et visualiser des tâches, qui sont des instruments que le sujet doit compléter à la maison.'
              }),
              navigateOptions: {
                to: `/datahub/subjects/${DEMO_SUBJECT_ID}/assignments`
              },
              position: 'bottom-left',
              target: `a[data-nav-url="/datahub/subjects/${DEMO_SUBJECT_ID}/assignments"]`,
              title: t({
                en: 'Assignments',
                es: 'Tareas',
                fr: 'Tâches'
              })
            } satisfies WalkthroughStep
          ]
        : [])
    ];
  }, [resolvedLanguage]);
}
