import { Checkbox, Heading, Label } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';

type SubjectNamesSectionProps = {
  onChange: (isNameSavingEnabled: boolean) => void;
  title: string;
  value: boolean;
};

export const SubjectNamesSection = ({ onChange, title, value }: SubjectNamesSectionProps) => {
  const { t } = useTranslation();

  return (
    <section className="flex flex-col gap-3" data-testid="subject-names">
      <Heading variant="h5">{title}</Heading>
      <p className="text-muted-foreground text-sm">
        {t({
          en: 'Whether the first and last name typed to identify a subject are saved. When they are not, they stay in the browser, which uses them to compute the subject’s id and to show who the session in progress is for. Date of birth and sex are saved either way.',
          es: 'Indica si se guardan el nombre y el apellido que se introducen para identificar a un sujeto. Si no se guardan, permanecen en el navegador, que los usa para calcular el identificador del sujeto y para mostrar a quién corresponde la sesión en curso. La fecha de nacimiento y el sexo se guardan en ambos casos.',
          fr: "Indique si le prénom et le nom saisis pour identifier un sujet sont enregistrés. Sinon, ils restent dans le navigateur, qui s'en sert pour calculer l'identifiant du sujet et pour montrer à qui correspond la session en cours. La date de naissance et le sexe sont enregistrés dans les deux cas."
        })}
      </p>
      <p className="text-muted-foreground text-sm">
        {t({
          en: 'Turning this off deletes the names already saved. Turning it on saves the names of new subjects only: a subject who already exists gets no name when it is typed again.',
          es: 'Al desactivarlo se eliminan los nombres ya guardados. Al activarlo solo se guardan los nombres de los sujetos nuevos: un sujeto que ya existe no obtiene un nombre al volver a introducirlo.',
          fr: "La désactivation supprime les noms déjà enregistrés. L'activation n'enregistre que les noms des nouveaux sujets : un sujet qui existe déjà n'obtient pas de nom lorsque celui-ci est saisi de nouveau."
        })}
      </p>
      <div className="flex items-center gap-2">
        <Checkbox
          checked={value}
          data-testid="save-subject-names"
          id="save-subject-names"
          onCheckedChange={(checked) => onChange(checked === true)}
        />
        <Label htmlFor="save-subject-names">
          {t({
            en: 'Save First and Last Names',
            es: 'Guardar el nombre y el apellido',
            fr: 'Enregistrer le prénom et le nom'
          })}
        </Label>
      </div>
    </section>
  );
};
