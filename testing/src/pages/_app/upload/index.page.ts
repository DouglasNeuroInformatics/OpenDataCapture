import type { Locator, Page } from '@playwright/test';

import { AppPage } from '../route.page';

export class UploadPage extends AppPage {
  readonly searchInput: Locator;

  constructor(page: Page) {
    super(page);
    this.searchInput = page.getByPlaceholder('Search by instrument title');
  }

  /**
   * Filters the instrument list down to `title` and clicks the matching row. Matches the cell text
   * exactly, since the list also contains other titles that share `title` as a substring (e.g. "Happiness
   * Questionnaire" and "Happiness Questionnaire (With General Consent)").
   */
  async selectInstrument(title: string) {
    await this.searchInput.fill(title);
    await this.$ref.getByTestId('data-table-body').getByText(title, { exact: true }).click();
  }
}
