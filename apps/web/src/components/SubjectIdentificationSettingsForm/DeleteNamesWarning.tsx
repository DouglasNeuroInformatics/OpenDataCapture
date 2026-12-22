import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

type DeleteNamesWarningProps = {
  isCountFailed: boolean;
  /** How many subjects have a name saved, or undefined while that is unknown. */
  subjectCount: number | undefined;
};

/** What the administrator confirms by turning off the saving of names. */
export const DeleteNamesWarning = ({ isCountFailed, subjectCount }: DeleteNamesWarningProps) => {
  const { t } = useTranslation();

  if (isCountFailed) {
    return (
      <p className="text-destructive text-sm font-medium" data-testid="delete-names-count-failed">
        {t({
          en: 'The number of subjects with a saved name could not be read. Close this dialog and try again.',
          es: 'No se pudo leer el número de sujetos con un nombre guardado. Cierre este cuadro de diálogo e inténtelo de nuevo.',
          fr: "Le nombre de sujets ayant un nom enregistré n'a pas pu être lu. Fermez cette boîte de dialogue et réessayez."
        })}
      </p>
    );
  } else if (subjectCount === undefined) {
    return (
      <p className="text-sm">
        {t({
          en: 'Counting the subjects with a saved name…',
          es: 'Contando los sujetos con un nombre guardado…',
          fr: 'Décompte des sujets ayant un nom enregistré…'
        })}
      </p>
    );
  } else if (subjectCount === 0) {
    return (
      <p className="text-sm" data-testid="no-names-to-delete">
        {t({
          en: 'The names of new subjects will no longer be saved. No subject has a name saved, so nothing will be deleted.',
          es: 'Los nombres de los sujetos nuevos dejarán de guardarse. Ningún sujeto tiene un nombre guardado, por lo que no se eliminará nada.',
          fr: "Les noms des nouveaux sujets ne seront plus enregistrés. Aucun sujet n'a de nom enregistré : rien ne sera supprimé."
        })}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="delete-names-warning">
      <p className="text-destructive font-medium" data-testid="delete-names-count">
        {t(
          {
            en: 'Subjects whose first and last name will be permanently deleted, in every group: {}',
            es: 'Sujetos cuyo nombre y apellido se eliminarán de forma permanente, en todos los grupos: {}',
            fr: 'Sujets dont le prénom et le nom seront supprimés définitivement, dans tous les groupes : {}'
          },
          { args: [subjectCount] }
        )}
      </p>
      <ul className="list-disc pl-5">
        <li>
          {t({
            en: 'The names cannot be recovered. Turning this setting back on does not bring them back.',
            es: 'Los nombres no se pueden recuperar. Volver a activar esta opción no los restaura.',
            fr: 'Les noms ne peuvent pas être récupérés. Réactiver ce paramètre ne les rétablit pas.'
          })}
        </li>
        <li>
          {t({
            en: 'Existing backups of the database still contain them.',
            es: 'Las copias de seguridad existentes de la base de datos todavía los contienen.',
            fr: 'Les sauvegardes existantes de la base de données les contiennent toujours.'
          })}
        </li>
        <li>
          {t({
            en: 'Dates of birth, sexes, sessions and records are kept.',
            es: 'Las fechas de nacimiento, los sexos, las sesiones y los registros se conservan.',
            fr: 'Les dates de naissance, les sexes, les sessions et les enregistrements sont conservés.'
          })}
        </li>
      </ul>
    </div>
  );
};
