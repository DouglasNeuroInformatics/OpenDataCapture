import { Button, Dialog } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Language } from '@opendatacapture/schemas/core';

import type { WalkthroughName } from '@/store/types';

const WALKTHROUGH_LABELS = {
  BULK_REMOTE_ASSIGNMENTS: {
    description: {
      en: 'How to create a batch of links for many subjects and several instruments at home.',
      es: 'Cómo crear un lote de enlaces para muchos sujetos y varios instrumentos en casa.',
      fr: 'Comment créer un lot de liens pour plusieurs sujets et plusieurs instruments à la maison.'
    },
    label: {
      en: 'Remote Assignments for a Group',
      es: 'Tareas remotas para un grupo',
      fr: 'Tâches à distance pour un groupe'
    }
  },
  REMOTE_ASSIGNMENT: {
    description: {
      en: 'How to create a link for one subject to complete an instrument at home.',
      es: 'Cómo crear un enlace para que un sujeto complete un instrumento en casa.',
      fr: "Comment créer un lien pour qu'un sujet complète un instrument à la maison."
    },
    label: {
      en: 'Remote Assignment for One Subject',
      es: 'Tarea remota para un sujeto',
      fr: 'Tâche à distance pour un sujet'
    }
  },
  WELCOME: {
    description: {
      en: 'An overview of the platform: the Dashboard, the Data Hub, and running a session.',
      es: 'Una introducción a la plataforma: el Panel de control, el Centro de datos y cómo realizar una sesión.',
      fr: "Un aperçu de la plateforme : le Tableau de bord, le Centre de données et le déroulement d'une session."
    },
    label: {
      en: 'Welcome Tutorial',
      es: 'Tutorial de bienvenida',
      fr: "Tutoriel d'accueil"
    }
  }
} as const satisfies {
  [K in WalkthroughName]: { description: { [L in Language]: string }; label: { [L in Language]: string } };
};

type WalkthroughPickerProps = {
  isOpen: boolean;
  onDismiss: () => void;
  onSelect: (name: WalkthroughName) => void;
  /** The tutorials to offer, in the order they are offered. */
  walkthroughs: WalkthroughName[];
};

/** The menu the tutorial item in the account menu opens, one button per tutorial the user can run. */
export const WalkthroughPicker = ({ isOpen, onDismiss, onSelect, walkthroughs }: WalkthroughPickerProps) => {
  const { t } = useTranslation();

  return (
    // Closing is the only change this dialog reports: it has no trigger of its own, since the
    // account menu is what opens it.
    <Dialog open={isOpen} onOpenChange={onDismiss}>
      <Dialog.Content data-testid="walkthrough-picker">
        <Dialog.Header>
          <Dialog.Title>
            {t({
              en: 'Choose a Tutorial',
              es: 'Elegir un tutorial',
              fr: 'Choisir un tutoriel'
            })}
          </Dialog.Title>
          <Dialog.Description>
            {t({
              en: 'Each one walks through the interface a step at a time.',
              es: 'Cada uno recorre la interfaz paso a paso.',
              fr: "Chacun parcourt l'interface étape par étape."
            })}
          </Dialog.Description>
        </Dialog.Header>
        <div className="flex flex-col gap-3">
          {walkthroughs.map((name) => (
            <Button
              className="h-auto w-full flex-col items-start justify-start gap-1 px-4 py-3 text-left whitespace-normal"
              data-testid={`walkthrough-option-${name}`}
              key={name}
              type="button"
              variant="outline"
              onClick={() => onSelect(name)}
            >
              <span className="text-base font-semibold">{t(WALKTHROUGH_LABELS[name].label)}</span>
              <span className="text-muted-foreground text-sm font-normal">
                {t(WALKTHROUGH_LABELS[name].description)}
              </span>
            </Button>
          ))}
        </div>
      </Dialog.Content>
    </Dialog>
  );
};
