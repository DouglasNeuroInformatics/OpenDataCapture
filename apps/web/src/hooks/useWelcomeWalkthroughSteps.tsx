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
              en: 'This tutorial shows you how to find a subject, start a session and review the results of an assessment. Use Next to follow along. You won’t need to enter any data. To take the tour again, click your profile icon at the bottom of the sidebar. Choose Tutorial from the menu, then select Welcome Tutorial.',
              es: 'Este tutorial le muestra cómo buscar a un sujeto, iniciar una sesión y consultar los resultados de una evaluación. Elija Siguiente para avanzar. No tendrá que introducir datos. Para repetir el tutorial, haga clic en el icono de su perfil en la parte inferior de la barra lateral. Elija Tutorial en el menú y luego seleccione Tutorial de bienvenida.',
              fr: 'Ce tutoriel vous montre comment trouver un sujet, démarrer une session et consulter les résultats d’une évaluation. Choisissez Suivant pour avancer. Vous n’aurez aucune donnée à saisir. Pour revoir ce tutoriel, cliquez sur l’icône de votre profil au bas de la barre latérale. Choisissez Tutoriel dans le menu, puis sélectionnez Tutoriel d’accueil.'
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
              en: 'Open Dashboard in the sidebar to see how many subjects, instruments and records your group has. Use the charts to track the number of sessions and records over time.',
              es: 'Abra Panel de control en la barra lateral para ver cuántos sujetos, instrumentos y registros tiene su grupo. Los gráficos muestran cómo ha variado el número de sesiones y de registros recopilados a lo largo del tiempo.',
              fr: 'Dans la barre latérale, choisissez Tableau de bord pour voir le nombre de sujets, d’instruments et d’enregistrements de votre groupe. Les graphiques montrent comment le nombre de sessions et d’enregistrements évolue au fil du temps.'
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
              en: 'To find a subject, open Data Hub in the sidebar and choose Subjects. The table shows how many records you have for each subject and when you last collected data for them.',
              es: 'Para buscar a un sujeto, abra Centro de datos en la barra lateral y elija Sujetos. La tabla muestra cuántos registros tiene de cada sujeto y cuándo recopiló datos por última vez para ese sujeto.',
              fr: 'Pour trouver un sujet, ouvrez le Centre de données dans la barre latérale et choisissez Sujets. Le tableau indique le nombre d’enregistrements de chaque sujet et la date de la dernière collecte de données pour ce sujet.'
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
              en: 'Enter all or part of the subject’s ID in the search bar to narrow the list. Double-click the subject’s row to open their records.',
              es: 'Introduzca el identificador del sujeto o parte de él en la barra de búsqueda para reducir la lista. Haga doble clic en la fila del sujeto para abrir sus registros.',
              fr: 'Saisissez tout ou partie de l’identifiant du sujet dans la barre de recherche pour réduire la liste. Double-cliquez sur la ligne du sujet pour ouvrir ses enregistrements.'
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
              en: 'If you identified a subject using personal information, you can find them again without their ID. Choose Subject Lookup, select the same identification method and enter the same details. If they match, the subject’s records open.',
              es: 'Si identificó a un sujeto con sus datos personales, puede volver a encontrarlo sin su identificador. Elija Buscar sujeto, seleccione el mismo método de identificación e introduzca los mismos datos. Si coinciden, se abrirán los registros del sujeto.',
              fr: 'Si vous avez identifié un sujet à l’aide de ses renseignements personnels, vous pouvez le retrouver sans son identifiant. Choisissez Trouver un sujet, sélectionnez la même méthode d’identification et saisissez les mêmes renseignements. S’ils correspondent, les enregistrements du sujet s’affichent.'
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
          en: 'To export records for several subjects, use the search bar or filters to narrow the list. Choose Download, then CSV, JSON or Excel. The file includes records for all subjects who match, even those on other pages.',
          es: 'Para exportar los registros de varios sujetos, use la barra de búsqueda o los filtros para reducir la lista. Elija Descargar y luego CSV, JSON o Excel. El archivo incluye los registros de todos los sujetos que coinciden, incluso los de otras páginas.',
          fr: 'Pour exporter les enregistrements de plusieurs sujets, utilisez la barre de recherche ou les filtres pour réduire la liste. Choisissez Télécharger, puis CSV, JSON ou Excel. Le fichier comprend les enregistrements de tous les sujets qui répondent à vos critères, même ceux des autres pages.'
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
          en: 'To record an assessment, choose Start Session in the sidebar. A session links the instruments you administer to one subject. First, identify the subject. Then choose the type of assessment.',
          es: 'Para registrar una evaluación, elija Iniciar una sesión en la barra lateral. Una sesión vincula los instrumentos que administra con un solo sujeto. Primero identifique al sujeto y luego elija el tipo de evaluación.',
          fr: 'Pour consigner une évaluation, choisissez Démarrer une session dans la barre latérale. Une session associe les instruments que vous administrez à un seul sujet. Identifiez d’abord le sujet, puis choisissez le type d’évaluation.'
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
          en: 'Choose how to identify the subject from the options available to you. For example, Custom Identifier lets you enter an ID, while Personal Information generates one in your browser from the subject’s name, date of birth and sex.',
          es: 'Elija cómo identificar al sujeto entre las opciones disponibles. Por ejemplo, Identificador personalizado le permite introducir un identificador. Con Información personal, su navegador genera uno a partir del nombre, los apellidos, la fecha de nacimiento y el sexo del sujeto.',
          fr: 'Choisissez une méthode d’identification parmi les options disponibles. Par exemple, Identifiant personnalisé vous permet de saisir un identifiant. Avec Renseignements personnels, votre navigateur en génère un à partir du prénom, du nom, de la date de naissance et du sexe du sujet.'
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
          en: 'If you choose Custom Identifier, enter the ID your group uses for this subject. When the subject returns, use the same ID in the same group to keep their records together.',
          es: 'Si elige Identificador personalizado, introduzca el identificador que su grupo usa para este sujeto. Cuando el sujeto regrese, use el mismo identificador en el mismo grupo para mantener juntos sus registros.',
          fr: 'Si vous choisissez Identifiant personnalisé, saisissez l’identifiant que votre groupe utilise pour ce sujet. Lorsque le sujet revient, utilisez le même identifiant dans le même groupe pour regrouper ses enregistrements.'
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
          en: 'Choose In-Person to record an assessment as it happens. If you’re entering results you collected earlier, choose Retrospective and enter the date and time of the original assessment.',
          es: 'Elija En persona para registrar una evaluación mientras se realiza. Si va a introducir resultados que recopiló antes, elija Retrospectiva e indique la fecha y la hora de la evaluación original.',
          fr: 'Choisissez En personne pour consigner une évaluation en cours. Si vous saisissez des résultats recueillis auparavant, choisissez Rétrospective et indiquez la date et l’heure de l’évaluation initiale.'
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
          en: 'Once you start a session, check the subject’s details in the sidebar before you administer an instrument. This tutorial uses an example session so you can follow the next steps without starting a real one.',
          es: 'Una vez iniciada la sesión, compruebe los datos del sujeto en la barra lateral antes de administrar un instrumento. Este tutorial usa una sesión de ejemplo para que pueda seguir los próximos pasos sin iniciar una sesión real.',
          fr: 'Une fois la session démarrée, vérifiez les renseignements du sujet dans la barre latérale avant d’administrer un instrument. Ce tutoriel utilise une session fictive pour vous permettre de suivre les prochaines étapes sans démarrer de véritable session.'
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
          en: 'Choose Administer Instrument in the sidebar to see the instruments available to your group. Search by title or tag, then select an instrument’s card to open it for the current subject.',
          es: 'Elija Administrar instrumento en la barra lateral para ver los instrumentos disponibles para su grupo. Busque por título o etiqueta y seleccione la tarjeta del instrumento para abrirlo en la sesión actual.',
          fr: 'Choisissez Administrer un instrument dans la barre latérale pour voir les instruments accessibles à votre groupe. Faites une recherche par titre ou par étiquette, puis sélectionnez la fiche de l’instrument pour l’ouvrir dans la session en cours.'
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
          en: 'During a session, choose View Current Subject in the sidebar to open the subject’s records without searching for their ID. After the session ends, you can find the same records under Data Hub, then Subjects.',
          es: 'Durante una sesión, elija Ver el sujeto actual en la barra lateral para abrir sus registros sin buscar su identificador. Una vez finalizada la sesión, puede volver a consultarlos en Centro de datos, en la sección Sujetos.',
          fr: 'Pendant une session, choisissez Voir le sujet actuel dans la barre latérale pour ouvrir ses enregistrements sans chercher son identifiant. Une fois la session terminée, vous pouvez les retrouver en choisissant Centre de données, puis Sujets.'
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
          en: 'In the Table tab, choose an instrument to see the subject’s records for it. Each row shows one record and the date you collected it. Double-click a row to see the details.',
          es: 'En la pestaña Tabla, elija un instrumento para consultar los registros del sujeto correspondientes a ese instrumento. Cada fila muestra un registro y la fecha de recopilación. Haga doble clic en una fila para ver los detalles.',
          fr: 'Dans l’onglet Tableau, choisissez un instrument pour consulter les enregistrements du sujet pour cet instrument. Chaque ligne présente un enregistrement et sa date de collecte. Double-cliquez sur une ligne pour en voir les détails.'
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
          en: 'To save a copy of this subject’s records for the selected instrument, choose Download. You can save the data as a CSV, TSV, JSON or Excel file.',
          es: 'Para guardar una copia de los registros del sujeto correspondientes al instrumento seleccionado, elija Descargar. Puede guardar los datos en un archivo CSV, TSV, JSON o Excel.',
          fr: 'Pour conserver une copie des enregistrements du sujet pour l’instrument sélectionné, choisissez Télécharger. Vous pouvez enregistrer les données dans un fichier CSV, TSV, JSON ou Excel.'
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
          en: 'To see how the subject’s results change over time, open Graph and choose an instrument. Use Measures to select one or more values to plot, then choose the time period you want to review.',
          es: 'Para ver cómo cambian los resultados del sujeto con el tiempo, abra Gráfico y elija un instrumento. En Medidas, seleccione uno o varios valores para representar y luego elija el período que desea analizar.',
          fr: 'Pour voir comment les résultats du sujet évoluent au fil du temps, ouvrez l’onglet Graphique et choisissez un instrument. Dans Mesures, sélectionnez une ou plusieurs valeurs à tracer, puis choisissez la période à examiner.'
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
                en: 'A remote assignment lets a subject complete an instrument at home. Open Assignments to check the status of each assignment. Select a row to see its link and QR code.',
                es: 'Una tarea remota permite que el sujeto complete un instrumento en casa. Abra Tareas para consultar el estado de cada tarea. Seleccione una fila para ver el enlace y el código QR.',
                fr: 'Une tâche à distance permet au sujet de compléter un instrument à la maison. Ouvrez l’onglet Tâches pour vérifier le statut de chaque tâche. Sélectionnez une ligne pour retrouver le lien et le code QR.'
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
