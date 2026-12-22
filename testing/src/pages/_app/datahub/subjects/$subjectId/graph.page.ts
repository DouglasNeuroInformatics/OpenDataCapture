import type { Locator, Page } from '@playwright/test';

import { AppPage } from '../../../route.page';

export class SubjectGraphPage extends AppPage {
  readonly chart: Locator;
  readonly instrumentSelectTrigger: Locator;
  readonly measuresButton: Locator;

  constructor(page: Page) {
    super(page);
    // Scoped because the table page has the same select, and stays on screen for a moment after its Graph tab
    // is clicked.
    this.instrumentSelectTrigger = page
      .getByTestId('instrument-select-dropdown-container')
      .getByTestId('select-instrument-dropdown-trigger');
    this.measuresButton = page.getByRole('button', { name: 'Measures' });
    this.chart = page.getByTestId('subject-graph-chart');
  }

  /**
   * The dots plotted for one measure. Each selected measure also gets a dashed group-trend line
   * whose points carry the same `.recharts-line-dot` class and appear only once the linear-model
   * query resolves, so an unscoped locator matches one or two elements depending on timing.
   */
  measureDots(label: string): Locator {
    return this.chart.locator(`.recharts-line-dot[name="${label}"]`);
  }

  async selectInstrument(title: string) {
    await this.instrumentSelectTrigger.click();
    await this.$ref.getByRole('option', { name: title }).click();
  }

  async selectMeasure(label: string) {
    await this.measuresButton.click();
    await this.$ref.getByRole('menuitemcheckbox', { name: label }).click();
    await this.$ref.keyboard.press('Escape');
  }
}
