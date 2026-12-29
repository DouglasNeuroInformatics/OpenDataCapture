import { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { CreateSeriesPreview } from '@/components/CreateSeriesPreview';
import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import type { WalkthroughStep } from '@/utils/walkthrough';

/** Where the group being worked in is named, and switched: the top of the sidebar. */
const GROUP_SWITCHER = '[data-testid="group-switcher"]';

const DASHBOARD_PAGE = { to: '/dashboard' };
const MANAGE_PAGE = { to: '/group/manage' };

/**
 * What a group manager can change about the group they are working in: which group that is, which
 * instruments it may administer, and how it identifies its subjects. Nothing is submitted; every
 * step points at a control and says what it does.
 */
export function useManageGroupWalkthroughSteps(): WalkthroughStep[] {
  const { resolvedLanguage, t } = useTranslation();
  const { data: setupState } = useSetupStateQuery();
  // What `/group/manage` itself computes to serve the page read-only: a deployed demo lets anyone
  // sign in, so its groups are shown rather than opened for editing.
  const isReadOnly = Boolean(setupState.isDemo) && import.meta.env.PROD;

  return useMemo<WalkthroughStep[]>(() => {
    return [
      {
        content: t({
          en: `The Group box at the top of the sidebar names the group you are working in. Every subject, instrument and record you see belongs to it. This tutorial shows what you can change about a group, and what each setting affects.${
            isReadOnly
              ? ' On this demo, a group is shown but cannot be changed, so some of the controls named here are disabled and others are not shown at all.'
              : ''
          }`,
          es: `El cuadro Grupo, en la parte superior de la barra lateral, indica el grupo en el que está trabajando. Todos los sujetos, instrumentos y registros que ve pertenecen a ese grupo. Este tutorial muestra lo que puede cambiar en un grupo y a qué afecta cada ajuste.${
            isReadOnly
              ? ' En esta demostración, un grupo se muestra pero no se puede modificar, por lo que algunos de los controles que se nombran aquí están desactivados y otros no aparecen.'
              : ''
          }`,
          fr: `La case Groupe, en haut de la barre latérale, indique le groupe dans lequel vous travaillez. Tous les sujets, instruments et enregistrements que vous voyez lui appartiennent. Ce tutoriel montre ce que vous pouvez modifier dans un groupe et ce que chaque paramètre change.${
            isReadOnly
              ? ' Dans cette démonstration, un groupe est affiché mais ne peut pas être modifié : certains des contrôles nommés ici sont désactivés et d’autres ne sont pas affichés.'
              : ''
          }`
        }),
        navigateOptions: DASHBOARD_PAGE,
        position: 'right-top',
        target: GROUP_SWITCHER,
        title: t({
          en: 'Your Group',
          es: 'Su grupo',
          fr: 'Votre groupe'
        })
      },
      {
        content: t({
          en: 'If you belong to more than one group, select the Group box and choose another group from the list. Switching ends any session in progress, because a session belongs to one group. Where that list is offered, the star beside the box opens the group you choose the next time you sign in. A manager of one group is shown its name instead, with neither list nor star.',
          es: 'Si pertenece a más de un grupo, seleccione el cuadro Grupo y elija otro grupo de la lista. Cambiar de grupo finaliza cualquier sesión en curso, porque una sesión pertenece a un solo grupo. Donde se ofrece esa lista, la estrella junto al cuadro abre el grupo que elija la próxima vez que inicie sesión. A quien gestiona un solo grupo se le muestra su nombre, sin lista ni estrella.',
          fr: 'Si vous appartenez à plus d’un groupe, sélectionnez la case Groupe et choisissez un autre groupe dans la liste. Le changement de groupe met fin à la session en cours, car une session appartient à un seul groupe. Là où cette liste est proposée, l’étoile à côté de la case ouvre le groupe choisi à votre prochaine connexion. Le gestionnaire d’un seul groupe en voit le nom, sans liste ni étoile.'
        }),
        navigateOptions: DASHBOARD_PAGE,
        position: 'right-top',
        target: GROUP_SWITCHER,
        title: t({
          en: 'Switching Groups',
          es: 'Cambiar de grupo',
          fr: 'Changer de groupe'
        })
      },
      {
        content: t({
          en: 'Choose Manage Group in the sidebar to open the settings of the group you are working in. Everything on that page applies to this group alone, and nothing is saved until you submit it.',
          es: 'Elija Gestionar grupo en la barra lateral para abrir los ajustes del grupo en el que está trabajando. Todo lo que hay en esa página se aplica solo a este grupo, y no se guarda nada hasta que la envíe.',
          fr: 'Choisissez Gérer le groupe dans la barre latérale pour ouvrir les paramètres du groupe dans lequel vous travaillez. Tout ce qui se trouve sur cette page s’applique à ce groupe seulement, et rien n’est enregistré tant que vous ne l’avez pas soumise.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'bottom-left',
        target: 'button[data-nav-url="/group/manage"]',
        title: t({
          en: 'Manage Group',
          es: 'Gestionar grupo',
          fr: 'Gérer le groupe'
        })
      },
      {
        content: t({
          en: 'Accessible Instruments is the list of instruments your group may administer. Select the checkbox beside an instrument to add it, and clear the checkbox to take it away. The list is divided into Forms, Interactive Tasks, File Uploads and Series, and the search bar narrows all four at once. Select the eye beside an instrument to read it before you choose it.',
          es: 'Instrumentos accesibles es la lista de instrumentos que su grupo puede administrar. Marque la casilla junto a un instrumento para añadirlo y desmárquela para quitarlo. La lista se divide en Formularios, Tareas interactivas, Carga de archivos y Series, y la barra de búsqueda reduce las cuatro a la vez. Seleccione el ojo junto a un instrumento para leerlo antes de elegirlo.',
          fr: 'Instruments accessibles est la liste des instruments que votre groupe peut administrer. Cochez la case à côté d’un instrument pour l’ajouter, et décochez-la pour le retirer. La liste est divisée en Formulaires, Tâches interactives, Téléversement de fichiers et Séries, et la barre de recherche réduit les quatre à la fois. Sélectionnez l’œil à côté d’un instrument pour le lire avant de le choisir.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'bottom-left',
        target: '[data-testid="group-accessible-instruments"]',
        title: t({
          en: 'Accessible Instruments',
          es: 'Instrumentos accesibles',
          fr: 'Instruments accessibles'
        })
      },
      {
        content: t({
          en: 'A series administers several instruments one after another, so the person completing them moves straight from one to the next instead of choosing each in turn. The series your group has made are listed under this heading, and a series is an instrument like any other: tick it in Accessible Instruments and it can be administered in a session. Create Series, beside this heading, opens a pop-up.',
          es: 'Una serie administra varios instrumentos uno tras otro, de modo que quien los completa pasa directamente de uno al siguiente en lugar de elegir cada uno. Las series creadas por su grupo aparecen debajo de este encabezado, y una serie es un instrumento como cualquier otro: márquela en Instrumentos accesibles y podrá administrarse en una sesión. Crear serie, junto a este encabezado, abre una ventana emergente.',
          fr: 'Une série administre plusieurs instruments l’un après l’autre : la personne qui les remplit passe directement de l’un à l’autre au lieu de les choisir un à un. Les séries créées par votre groupe sont listées sous ce titre, et une série est un instrument comme les autres : cochez-la dans Instruments accessibles et elle peut être administrée au cours d’une session. Créer une série, à côté de ce titre, ouvre une fenêtre contextuelle.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'bottom-left',
        target: '[data-testid="group-series-section"]',
        title: t({
          en: 'Create Series',
          es: 'Crear serie',
          fr: 'Créer une série'
        })
      },
      {
        content: t({
          en: 'Give the series a name that no other instrument uses, and select at least two instruments: the order you select them in is the order they are administered. A series your own group created can be deleted again from the list on this page; an instrument shared across the instance cannot. The pop-up shown here is an example, so the tutorial creates no series.',
          es: 'Asigne a la serie un nombre que no use ningún otro instrumento y seleccione al menos dos instrumentos: el orden en que los seleccione es el orden en que se administran. Una serie creada por su propio grupo puede eliminarse de nuevo desde la lista de esta página; un instrumento compartido por toda la instancia no. La ventana emergente que se muestra aquí es un ejemplo, por lo que el tutorial no crea ninguna serie.',
          fr: 'Donnez à la série un nom qu’aucun autre instrument n’utilise, puis sélectionnez au moins deux instruments : l’ordre dans lequel vous les sélectionnez est celui dans lequel ils sont administrés. Une série créée par votre propre groupe peut être supprimée de la liste de cette page ; un instrument partagé par toute l’instance ne le peut pas. La fenêtre contextuelle montrée ici est un exemple : le tutoriel ne crée aucune série.'
        }),
        navigateOptions: MANAGE_PAGE,
        // Beside the drawing rather than over it: a card above or below the pop-up would be held
        // inside the viewport by covering the fields it is describing.
        position: 'left-top',
        stage: <CreateSeriesPreview />,
        target: '[data-testid="create-series-preview"]',
        title: t({
          en: 'Build the Series',
          es: 'Crear la serie',
          fr: 'Composer la série'
        })
      },
      {
        content: t({
          en: 'Preferred Subject ID Display Length sets how many characters of a subject’s identifier are shown in tables and on the session card. The identifier itself is unchanged: only what appears on screen is shortened. Left empty, the first nine characters are shown.',
          es: 'La longitud preferida del identificador de sujeto que se muestra determina cuántos caracteres del identificador de un sujeto aparecen en las tablas y en la tarjeta de sesión. El identificador en sí no cambia: solo se acorta lo que aparece en pantalla. Si se deja vacío, se muestran los nueve primeros caracteres.',
          fr: 'La longueur d’affichage préférée de l’identifiant du sujet détermine le nombre de caractères de l’identifiant affichés dans les tableaux et sur la fiche de session. L’identifiant lui-même ne change pas : seul ce qui apparaît à l’écran est raccourci. Laissé vide, les neuf premiers caractères sont affichés.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'bottom-left',
        target: 'div[data-field-group="subjectIdDisplayLength"]',
        title: t({
          en: 'Subject ID Display Length',
          es: 'Longitud del identificador que se muestra',
          fr: 'Longueur d’affichage de l’identifiant'
        })
      },
      {
        content: t({
          en: 'Setting Apply Minimum Age for Subjects to True adds a Minimum Age field. While a minimum age is set, identifying a subject by their personal information refuses a date of birth that makes them younger than it, so no session can be started for that subject.',
          es: 'Si establece Aplicar una edad mínima a los sujetos en Verdadero, aparece el campo Edad mínima. Mientras haya una edad mínima establecida, identificar a un sujeto con sus datos personales rechaza una fecha de nacimiento que lo haga más joven que esa edad, por lo que no se puede iniciar ninguna sesión para ese sujeto.',
          fr: 'Si vous réglez Appliquer un âge minimum aux sujets sur Vrai, le champ Âge minimum apparaît. Tant qu’un âge minimum est défini, l’identification d’un sujet par ses renseignements personnels refuse une date de naissance qui le rend plus jeune que cet âge, et aucune session ne peut être démarrée pour ce sujet.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'bottom-left',
        target: 'div[data-field-group="minimumAgeApplied"]',
        title: t({
          en: 'Minimum Age',
          es: 'Edad mínima',
          fr: 'Âge minimum'
        })
      },
      {
        content: t({
          en: 'Subject Identification Method (Default) is the method the Start Session form opens on in this group. The methods it offers are the ones your administrator has switched on for the instance, so this chooses between them rather than adding one.',
          es: 'El método de identificación del sujeto (predeterminado) es el método con el que se abre el formulario de inicio de sesión en este grupo. Los métodos que ofrece son los que su administrador ha activado para la instancia, por lo que esto elige entre ellos en lugar de añadir uno.',
          fr: 'La méthode d’identification du sujet par défaut est celle avec laquelle le formulaire de démarrage d’une session s’ouvre dans ce groupe. Les méthodes proposées sont celles que votre administrateur a activées pour l’instance : ce paramètre choisit parmi elles plutôt que d’en ajouter une.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'bottom-left',
        target: 'div[data-field-group="defaultIdentificationMethod"]',
        title: t({
          en: 'Default Identification Method',
          es: 'Método de identificación predeterminado',
          fr: 'Méthode d’identification par défaut'
        })
      },
      {
        content: t({
          en: 'Enter a regular expression in ID Validation Pattern to limit the identifiers this group accepts. A custom identifier that does not match it is refused when a session is started. Once a pattern is entered, two fields appear for the message shown when it is refused, in English and in French; without them the pattern itself is shown.',
          es: 'Introduzca una expresión regular en Patrón de validación del identificador para limitar los identificadores que acepta este grupo. Un identificador personalizado que no coincida se rechaza al iniciar una sesión. Una vez introducido un patrón, aparecen dos campos para el mensaje que se muestra cuando se rechaza, en inglés y en francés; sin ellos se muestra el propio patrón.',
          fr: 'Saisissez une expression régulière dans Modèle de validation d’identifiant pour limiter les identifiants que ce groupe accepte. Un identifiant personnalisé qui ne correspond pas est refusé au démarrage d’une session. Une fois un modèle saisi, deux champs apparaissent pour le message affiché en cas de refus, en anglais et en français ; sans eux, le modèle lui-même est affiché.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'bottom-left',
        target: 'div[data-field-group="idValidationRegex"]',
        title: t({
          en: 'ID Validation Pattern',
          es: 'Patrón de validación del identificador',
          fr: 'Modèle de validation d’identifiant'
        })
      },
      {
        content: t({
          en: 'A session instrument is a form completed as part of starting every session in this group, and the session is created only once that form is submitted. Only the forms selected in Accessible Instruments are offered here. Choose None for a group that starts a session without one.',
          es: 'Un instrumento de sesión es un formulario que se completa al iniciar cada sesión en este grupo, y la sesión se crea solo cuando se envía ese formulario. Aquí solo se ofrecen los formularios seleccionados en Instrumentos accesibles. Elija Ninguno para un grupo que inicia una sesión sin él.',
          fr: 'Un instrument de session est un formulaire rempli au démarrage de chaque session dans ce groupe, et la session n’est créée qu’une fois ce formulaire soumis. Seuls les formulaires sélectionnés dans Instruments accessibles sont proposés ici. Choisissez Aucun pour un groupe qui démarre une session sans formulaire.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'bottom-left',
        target: 'div[data-field-group="sessionInstrumentId"]',
        title: t({
          en: 'Session Instrument',
          es: 'Instrumento de sesión',
          fr: 'Instrument de session'
        })
      },
      {
        content: t({
          en: 'Series Completion Animation is what is drawn over the thank-you message when one of your subjects completes a series in person, and your choice applies to this group alone. Choose None for a study where a celebration could distress the person in front of the screen, or Use admin setting to follow the instance again. A remote assignment celebrates nothing either way.',
          es: 'La animación al completar una serie es lo que se muestra sobre el mensaje de agradecimiento cuando uno de sus sujetos completa una serie en persona, y su elección se aplica solo a este grupo. Elija Ninguna en un estudio en el que una celebración podría incomodar a la persona que está ante la pantalla, o Usar la configuración del administrador para volver a seguir la instancia. Una tarea remota no celebra nada en ningún caso.',
          fr: 'L’animation à la fin d’une série est ce qui est affiché par-dessus le message de remerciement lorsqu’un de vos sujets complète une série en personne, et votre choix s’applique à ce groupe seulement. Choisissez Aucune pour une étude où une célébration pourrait troubler la personne devant l’écran, ou Utiliser le paramètre de l’administrateur pour suivre de nouveau l’instance. Une tâche à distance ne célèbre rien dans tous les cas.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'left-top',
        target: '[data-testid="group-series-completion-animation-select"]',
        title: t({
          en: 'Series Completion Animation',
          es: 'Animación al completar una serie',
          fr: 'Animation à la fin d’une série'
        })
      },
      {
        content: t({
          en: 'Nothing on this page is saved until Submit is chosen, which writes the instruments, the settings and the animation together. If another manager changed the group while you were editing, your changes are kept rather than lost, and choosing Submit again applies them to the group as it now stands.',
          es: 'Nada de esta página se guarda hasta elegir Enviar, que escribe a la vez los instrumentos, los ajustes y la animación. Si otro gestor modificó el grupo mientras usted editaba, sus cambios se conservan en lugar de perderse, y al elegir Enviar de nuevo se aplican al grupo tal como está ahora.',
          fr: 'Rien sur cette page n’est enregistré tant que Soumettre n’est pas choisi, qui écrit ensemble les instruments, les paramètres et l’animation. Si un autre gestionnaire a modifié le groupe pendant votre édition, vos modifications sont conservées plutôt que perdues, et choisir Soumettre de nouveau les applique au groupe tel qu’il est maintenant.'
        }),
        navigateOptions: MANAGE_PAGE,
        position: 'top-left',
        target: '[data-testid="group-settings-form"] button[type="submit"]',
        title: t({
          en: 'Saving Your Changes',
          es: 'Guardar los cambios',
          fr: 'Enregistrer vos modifications'
        })
      }
    ];
  }, [isReadOnly, resolvedLanguage]);
}
