import type { Locator, Page } from '@playwright/test';

import { AppPage } from '../../route.page';

/**
 * The instrument runner. Overview, content and summary are three states behind the same URL, so
 * this page object is constructed directly after clicking an instrument card rather than navigated to.
 */
export class RenderInstrumentPage extends AppPage {
  readonly beginButton: Locator;
  /**
   * Whichever celebration is drawn over a completed series. Every one of them is an overlay named
   * `completion-<animation>`, which is the contract this matches on, so it holds for the animation
   * an administrator or group has chosen without naming them one by one.
   */
  readonly completionCelebration: Locator;
  readonly consentPreamble: Locator;
  readonly errorMessages: Locator;
  /** The red notice under the submit button after a submission fails validation. */
  readonly errorSummary: Locator;
  /** The hidden input behind the drop area of each file group, in the instrument's order. */
  readonly fileInputs: Locator;
  /** The first field, in render order, that libui marked with an error message. */
  readonly firstInvalidField: Locator;
  /** The Happiness Questionnaire's affirmative answer to "are you satisfied with your life?". */
  readonly happinessSatisfiedRadio: Locator;
  /** Asks the clinician to confirm leaving an instrument whose responses have not been submitted. */
  readonly leaveDialog: Locator;
  /** Confirms, inside the instrument, that the submission reached the server. */
  readonly savedNotice: Locator;
  /** Shown once every item of a series has been administered, in place of a scalar summary. */
  readonly seriesCompletionHeading: Locator;
  readonly submitButton: Locator;
  readonly summaryHeading: Locator;
  /** Shown above the submit button of a file instrument when its last submission did not go through. */
  readonly uploadFailure: Locator;

  constructor(page: Page) {
    super(page);
    this.beginButton = page.getByRole('button', { name: 'Begin' });
    this.consentPreamble = page.getByTestId('consent-preamble');
    this.happinessSatisfiedRadio = this.$ref.getByRole('radio', { name: 'Yes' });
    this.leaveDialog = page.getByTestId('blocker-dialog');
    this.completionCelebration = page.locator('[data-testid^="completion-"]');
    this.savedNotice = page.getByTestId('submission-saved-notice');
    this.seriesCompletionHeading = page.getByRole('heading', { name: /Thank You/i });
    this.submitButton = page.getByRole('button', { name: 'Submit' });
    this.summaryHeading = page.getByRole('heading', { name: /Summary of Results/i });
    this.errorMessages = page.getByTestId('error-message-text');
    this.errorSummary = page.getByTestId('form-error-summary');
    this.fileInputs = page.getByTestId('dropzone').locator('input[type="file"]');
    this.uploadFailure = page.getByTestId('error-box').filter({ hasText: 'Something Went Wrong' });
    this.firstInvalidField = page.locator('[data-field-group]:has([data-testid="error-message-text"])').first();
  }

  /**
   * Answers the Happiness Questionnaire with "No" overall and leaves the reason empty, which its
   * validation schema rejects.
   */
  async answerHappinessQuestionnaireDissatisfiedWithoutReason(steps = 4): Promise<void> {
    await this.setHappinessSliders(steps);
    await this.$ref.getByRole('radio', { name: 'No' }).click();
  }

  async begin(): Promise<void> {
    await this.beginButton.waitFor({ state: 'visible' });
    await this.beginButton.click();
  }

  /**
   * Answers a representative subset of the Enhanced Demographics Questionnaire: every field is
   * optional, so this exercises select, radio and number inputs without needing every field filled.
   */
  async completeEnhancedDemographicsQuestionnaire(): Promise<void> {
    await this.$ref.locator('[name="ethnicOrigin"]').selectOption('canadian');
    await this.$ref.locator('[name="gender"]').selectOption('female');
    await this.$ref.locator('[name="religion"]').selectOption('none');
    await this.$ref.locator('[name="firstLanguage"]').selectOption('english');
    // `.check()` is a real, coordinate-based click, which the app-wide toast notification (fixed to
    // the bottom of the viewport, per `NotificationHub`) can sit on top of for this instrument's
    // still-visible "session started" success toast. A direct native click skips hit-testing.
    await this.checkRadio(this.$ref.locator('[name="speaksEnglish"][value="true"]'));
    await this.checkRadio(this.$ref.locator('[name="speaksFrench"][value="false"]'));
    await this.$ref.locator('[name="householdSize"]').fill('3');
    await this.$ref.locator('[name="maritalStatus"]').selectOption('married');
    await this.$ref.locator('[name="numberChildren"]').fill('1');
    await this.$ref.locator('[name="postalCode"]').fill('A1A 1A1');
    await this.$ref.locator('[name="annualIncome"]').fill('50000');
    await this.$ref.locator('[name="employmentStatus"]').selectOption('fullTime');
    await this.$ref.locator('[name="yearsOfEducation"]').fill('16');
    await this.$ref.locator('[name="ageAtImmigration"]').fill('10');
    await this.checkRadio(this.$ref.locator('[name="isCanadianCitizen"][value="true"]'));
  }

  /**
   * Answers the Happiness Questionnaire: both 1-10 sliders and "Yes" overall, which leaves the
   * conditional follow-up fields unrendered. Sliders can't be set by `fill`, and dragging is
   * unreliable headless, so nudge them with arrow keys instead.
   */
  async completeHappinessQuestionnaire(steps = 4): Promise<void> {
    await this.setHappinessSliders(steps);
    await this.happinessSatisfiedRadio.click();
  }

  /**
   * Answers the Happiness Questionnaire with "No" overall, which its validation schema only accepts
   * alongside a reason, then checks each named cause in the `causesOfDissatisfaction` listbox — the
   * instrument's `z.set()` field — in the order given.
   */
  async completeHappinessQuestionnaireDissatisfied(causes: string[], steps = 4): Promise<void> {
    await this.setHappinessSliders(steps);
    await this.$ref.getByRole('radio', { name: 'No' }).click();
    await this.$ref.locator('[name="reasonNotSatisfied"]').fill('Not enough sleep');
    for (const cause of causes) {
      await this.$ref.getByRole('checkbox', { name: cause }).click();
    }
  }

  async confirmLeave(): Promise<void> {
    await this.leaveDialog.getByRole('button', { name: 'Yes' }).click();
  }

  async declineLeave(): Promise<void> {
    await this.leaveDialog.getByRole('button', { name: 'No' }).click();
  }

  async submit(): Promise<void> {
    await this.submitButton.click();
  }

  private async checkRadio(radio: Locator): Promise<void> {
    await radio.waitFor({ state: 'visible' });
    await radio.evaluate((element: HTMLInputElement) => {
      element.click();
    });
  }

  private async setHappinessSliders(steps: number): Promise<void> {
    const sliders = this.$ref.getByTestId('slider-thumb');
    await sliders.first().waitFor({ state: 'visible' });
    for (let index = 0; index < (await sliders.count()); index++) {
      const slider = sliders.nth(index);
      await slider.focus();
      for (let step = 0; step < steps; step++) {
        await slider.press('ArrowRight');
      }
    }
  }
}
