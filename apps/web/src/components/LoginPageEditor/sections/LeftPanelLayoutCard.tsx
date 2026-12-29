import { Card, Select } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import { PANEL_VERTICAL_ALIGNMENTS } from '@opendatacapture/schemas/setup';
import type { PanelVerticalAlignment } from '@opendatacapture/schemas/setup';

import { PANEL_VERTICAL_ALIGNMENT_LABELS } from '../constants';

import type { BrandingEditor } from '../hooks';

/** Where the left panel's content stack sits vertically. The footer stays at the bottom either way. */
export const LeftPanelLayoutCard = ({ editor }: { editor: BrandingEditor }) => {
  const { t } = useTranslation();
  const { form, update } = editor;
  return (
    <Card>
      <Card.Header>
        <Card.Title>
          {t({
            en: 'Content Vertical Alignment - Left Panel',
            es: 'Alineación vertical del contenido: panel izquierdo',
            fr: 'Alignement vertical du contenu - panneau gauche'
          })}
        </Card.Title>
        <Card.Description>
          {t({
            en: 'Where the content of the branding panel sits vertically. The footer stays at the bottom.',
            es: 'Dónde se sitúa verticalmente el contenido del panel de marca. El pie de página permanece abajo.',
            fr: 'Où le contenu du panneau se place verticalement. Le pied de page reste en bas.'
          })}
        </Card.Description>
      </Card.Header>
      <Card.Content>
        <div className="sm:max-w-xs">
          <Select
            value={form.panelVerticalAlignment}
            onValueChange={(v) => update('panelVerticalAlignment', v as PanelVerticalAlignment)}
          >
            <Select.Trigger
              aria-label={t({
                en: 'Content Vertical Alignment',
                es: 'Alineación vertical del contenido',
                fr: 'Alignement vertical du contenu'
              })}
              id="panelVerticalAlignment"
            >
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Group>
                {PANEL_VERTICAL_ALIGNMENTS.map((alignment) => (
                  <Select.Item key={alignment} value={alignment}>
                    {t(PANEL_VERTICAL_ALIGNMENT_LABELS[alignment])}
                  </Select.Item>
                ))}
              </Select.Group>
            </Select.Content>
          </Select>
        </div>
      </Card.Content>
    </Card>
  );
};
