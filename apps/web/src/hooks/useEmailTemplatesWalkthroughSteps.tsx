import { useMemo } from 'react';

import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

import { EmailTemplatePreview } from '@/components/EmailTemplatePreview';
import type { WalkthroughStep } from '@/utils/walkthrough';

const EMAIL_TEMPLATES_PAGE = { to: '/group/email-templates' };

/**
 * The built-in message, which is the first row of the template list on every instance: a custom
 * template is added after it, and the rows carry one test id between them rather than one each.
 */
const BUILT_IN_TEMPLATE_ROW = '[data-testid="template-row"]';

/**
 * The messages a group emails with a remote assignment link: the built-in one every instance has,
 * which of them a subject receives, how a group writes one of its own, and how it is changed or
 * deleted afterwards. Nothing is written or sent; every step points at a control and says what it
 * does, and the row and dialog only a group with its own template would see are drawn.
 */
export function useEmailTemplatesWalkthroughSteps(): WalkthroughStep[] {
  const { resolvedLanguage, t } = useTranslation();

  return useMemo<WalkthroughStep[]>(() => {
    return [
      {
        content: t({
          en: 'Choose Email Templates in the sidebar to open the messages your group sends with a remote assignment link. The subject receives one of these when you email them an assignment, and a template belongs to your group alone. This tutorial shows which message is sent and how to write one of your own.',
          es: 'Elija Plantillas de correo en la barra lateral para abrir los mensajes que su grupo envía con el enlace de una tarea remota. El sujeto recibe uno de ellos cuando le envía una tarea por correo electrónico, y una plantilla pertenece solo a su grupo. Este tutorial muestra qué mensaje se envía y cómo escribir uno propio.',
          fr: 'Choisissez Modèles de courriel dans la barre latérale pour ouvrir les messages que votre groupe envoie avec le lien d’une tâche à distance. Le sujet en reçoit un lorsque vous lui envoyez une tâche par courriel, et un modèle appartient à votre groupe seul. Ce tutoriel montre quel message est envoyé et comment en rédiger un vous-même.'
        }),
        navigateOptions: EMAIL_TEMPLATES_PAGE,
        position: 'bottom-left',
        target: 'button[data-nav-url="/group/email-templates"]',
        title: t({
          en: 'Email Templates',
          es: 'Plantillas de correo',
          fr: 'Modèles de courriel'
        })
      },
      {
        content: t({
          en: 'The list begins with the built-in message, followed by any template your group has written. Default marks the one a subject receives; choose Set Default beside another to send that one instead. Select the eye to read the built-in message without changing anything.',
          es: 'La lista comienza con el mensaje integrado, seguido de las plantillas que haya escrito su grupo. Predeterminada marca la que recibe un sujeto; elija Establecer como predeterminada junto a otra para enviar esa en su lugar. Seleccione el ojo para leer el mensaje integrado sin cambiar nada.',
          fr: 'La liste commence par le message intégré, suivi des modèles rédigés par votre groupe. Par défaut indique celui qu’un sujet reçoit ; choisissez Définir par défaut à côté d’un autre pour envoyer celui-là. Sélectionnez l’œil pour lire le message intégré sans rien changer.'
        }),
        navigateOptions: EMAIL_TEMPLATES_PAGE,
        position: 'bottom-left',
        target: BUILT_IN_TEMPLATE_ROW,
        title: t({
          en: 'The Default Message',
          es: 'El mensaje predeterminado',
          fr: 'Le message par défaut'
        })
      },
      {
        content: t({
          en: 'To write a message of your own, give it a name, choose a language, then fill in the subject and the body for that language. A language you have started must have both, and the name must differ from your group’s other templates.',
          es: 'Para escribir su propio mensaje, asígnele un nombre, elija un idioma y complete el asunto y el cuerpo en ese idioma. Un idioma que haya empezado debe tener ambos, y el nombre debe ser distinto del de las demás plantillas de su grupo.',
          fr: 'Pour rédiger votre propre message, donnez-lui un nom, choisissez une langue, puis remplissez l’objet et le corps dans cette langue. Une langue commencée doit avoir les deux, et le nom doit différer de celui des autres modèles de votre groupe.'
        }),
        navigateOptions: EMAIL_TEMPLATES_PAGE,
        position: 'top-left',
        target: '[data-testid="template-create-form"]',
        title: t({
          en: 'A Template of Your Own',
          es: 'Una plantilla propia',
          fr: 'Un modèle à vous'
        })
      },
      {
        content: t({
          en: 'These two buttons put {{url}} and {{expiresAt}} into the body where you left the cursor. They stand for the subject’s own link and the date it stops working, and the message a subject receives carries their values rather than the words. The body must contain both.',
          es: 'Estos dos botones colocan {{url}} y {{expiresAt}} en el cuerpo donde dejó el cursor. Representan el enlace propio del sujeto y la fecha en que deja de funcionar, y el mensaje que recibe el sujeto lleva esos valores en lugar de las palabras. El cuerpo debe contener ambos.',
          fr: 'Ces deux boutons insèrent {{url}} et {{expiresAt}} dans le corps, à l’endroit où vous avez laissé le curseur. Ils représentent le lien propre au sujet et la date à laquelle il cesse de fonctionner ; le message reçu par le sujet porte ces valeurs plutôt que les mots. Le corps doit contenir les deux.'
        }),
        navigateOptions: EMAIL_TEMPLATES_PAGE,
        position: 'bottom-right',
        target: '[data-testid="template-create-insert"]',
        title: t({
          en: 'The Link and Its Expiry',
          es: 'El enlace y su vencimiento',
          fr: 'Le lien et son expiration'
        })
      },
      {
        content: t({
          en: 'Add Template saves the message to your group and clears the form for the next one. If you have written only some of the languages your instance offers, a warning names the ones left out and asks whether to add it anyway. A new template is sent to nobody until you choose Set Default beside it.',
          es: 'Agregar plantilla guarda el mensaje en su grupo y vacía el formulario para el siguiente. Si solo ha escrito algunos de los idiomas que ofrece su instancia, un aviso nombra los que faltan y pregunta si desea agregarla de todos modos. Una plantilla nueva no se envía a nadie hasta que elija Establecer como predeterminada junto a ella.',
          fr: 'Ajouter le modèle enregistre le message dans votre groupe et vide le formulaire pour le suivant. Si vous n’avez rédigé qu’une partie des langues proposées par votre instance, un avertissement nomme celles qui manquent et demande s’il faut l’ajouter quand même. Un nouveau modèle n’est envoyé à personne tant que vous n’avez pas choisi Définir par défaut à côté de lui.'
        }),
        navigateOptions: EMAIL_TEMPLATES_PAGE,
        position: 'bottom-left',
        target: '[data-testid="template-create-submit"]',
        title: t({
          en: 'Add the Template',
          es: 'Agregar la plantilla',
          fr: 'Ajouter le modèle'
        })
      },
      {
        content: t({
          en: 'A template your group has written is listed with a pencil and a trash can, which the built-in message does not have. The pencil opens the template for editing. The row shown here is an example, so nothing on it belongs to your group.',
          es: 'Una plantilla escrita por su grupo aparece con un lápiz y una papelera, que el mensaje integrado no tiene. El lápiz abre la plantilla para editarla. La fila que se muestra aquí es un ejemplo, por lo que nada en ella pertenece a su grupo.',
          fr: 'Un modèle rédigé par votre groupe est listé avec un crayon et une corbeille, que le message intégré n’a pas. Le crayon ouvre le modèle pour le modifier. La ligne montrée ici est un exemple : rien ne s’y rapporte à votre groupe.'
        }),
        navigateOptions: EMAIL_TEMPLATES_PAGE,
        position: 'bottom-left',
        stage: <EmailTemplatePreview view="row" />,
        target: '[data-testid="template-preview-edit"]',
        title: t({
          en: 'Changing a Template',
          es: 'Modificar una plantilla',
          fr: 'Modifier un modèle'
        })
      },
      {
        content: t({
          en: 'Edit Template holds the same fields as the form below, already filled in, one language at a time. Save writes the message your group sends from then on; Cancel leaves it as it was. If another manager changed the group while you were editing, the save is refused rather than written over theirs.',
          es: 'Editar plantilla contiene los mismos campos que el formulario de abajo, ya completados, un idioma a la vez. Guardar escribe el mensaje que su grupo enviará a partir de entonces; Cancelar lo deja como estaba. Si otro gestor modificó el grupo mientras usted editaba, se rechaza el guardado en lugar de sobrescribir lo suyo.',
          fr: 'Modifier le modèle contient les mêmes champs que le formulaire ci-dessous, déjà remplis, une langue à la fois. Enregistrer écrit le message que votre groupe enverra désormais ; Annuler le laisse tel quel. Si un autre gestionnaire a modifié le groupe pendant votre édition, l’enregistrement est refusé plutôt qu’écrit par-dessus le sien.'
        }),
        navigateOptions: EMAIL_TEMPLATES_PAGE,
        // Beside the drawing rather than over it: a card above or below would be held inside the
        // viewport by covering the fields it is describing.
        position: 'left-top',
        stage: <EmailTemplatePreview view="edit" />,
        target: '[data-testid="template-preview-edit-dialog"]',
        title: t({
          en: 'Editing the Message',
          es: 'Modificar el mensaje',
          fr: 'Modifier le message'
        })
      },
      {
        content: t({
          en: 'The trash can deletes the template. Deleting the default does not leave your group without a message: the built-in one is used again, and a notice says so. Also, only your group’s own templates can be deleted.',
          es: 'La papelera elimina la plantilla. Eliminar la predeterminada no deja a su grupo sin mensaje: se vuelve a usar el integrado y un aviso lo indica. Además, solo pueden eliminarse las plantillas propias de su grupo.',
          fr: 'La corbeille supprime le modèle. Supprimer le modèle par défaut ne laisse pas votre groupe sans message : le message intégré est utilisé de nouveau, et un avis le signale. De plus, seuls les modèles de votre groupe peuvent être supprimés.'
        }),
        navigateOptions: EMAIL_TEMPLATES_PAGE,
        position: 'bottom-left',
        stage: <EmailTemplatePreview view="row" />,
        target: '[data-testid="template-preview-delete"]',
        title: t({
          en: 'Deleting a Template',
          es: 'Eliminar una plantilla',
          fr: 'Supprimer un modèle'
        })
      }
    ];
  }, [resolvedLanguage]);
}
