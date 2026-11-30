import type { Locator, Page } from '@playwright/test';

import { AppPage } from '../route.page';

export class UploadInstrumentPage extends AppPage {
  readonly duplicateRowsDialog: Locator;
  readonly errorHeading: Locator;
  readonly existingRows: Locator;
  readonly fileInput: Locator;
  readonly pageHeader: Locator;
  readonly repeatedRows: Locator;
  readonly submitButton: Locator;
  readonly templateButton: Locator;
  readonly tryAgainButton: Locator;
  readonly uploadOnlyNewRowsButton: Locator;

  constructor(page: Page) {
    super(page);
    this.pageHeader = page.getByTestId('page-header');
    this.fileInput = page.getByTestId('dropzone').locator('input[type="file"]');
    this.submitButton = page.getByRole('button', { name: 'Submit' });
    this.errorHeading = page.getByRole('heading', { name: 'An error has happened within the request' });
    this.tryAgainButton = page.getByRole('button', { name: 'Try Again' });
    this.templateButton = page.getByRole('button', { name: 'Template' });
    this.duplicateRowsDialog = page.getByTestId('duplicate-rows-dialog');
    this.existingRows = this.duplicateRowsDialog.getByTestId('existing-rows');
    this.repeatedRows = this.duplicateRowsDialog.getByTestId('repeated-rows');
    this.uploadOnlyNewRowsButton = this.duplicateRowsDialog.getByRole('button', { name: 'Upload Only New Rows' });
  }

  async cancelDuplicateRows() {
    await this.duplicateRowsDialog.getByRole('button', { exact: true, name: 'Cancel' }).click();
  }

  async uploadFile(file: Parameters<Locator['setInputFiles']>[0]) {
    await this.fileInput.setInputFiles(file);
  }
}
