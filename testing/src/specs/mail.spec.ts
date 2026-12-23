import { expect, test } from '../support/fixtures';

// Whether mail is on is a property of the instance, not of a test: it lives on `SetupState` and
// `isMailEnabled` gates UI across the whole app. Two spec files touching it would be scheduled into
// separate workers by `fullyParallel`, so one would flip the flag under the other — which is why
// every mail test lives in this one file, in serial mode. It also has to stay this way for the
// rest of the suite, which assumes mail is off; each block below states the flag it needs rather
// than inheriting whatever the previous one left behind.
test.describe.configure({ mode: 'serial' });

test.describe('mail settings', () => {
  test.use({ actingRole: 'ADMIN' });

  test.beforeAll(async ({ api }) => {
    await api.setMailEnabled(false);
  });

  // The save test below persists a different server, so the stored configuration is restored for
  // the delivery block and everything after it.
  test.afterAll(async ({ api }) => {
    await api.setMailEnabled(false);
  });

  // The whole save path — validate, persist, re-seed from the response — while the secret
  // itself never round-trips back to the browser.
  test('should save a valid configuration without ever rendering the stored password', async ({ getPageModel }) => {
    const settingsPage = await getPageModel('/admin/settings');
    await settingsPage.openTab('mail');
    await settingsPage.enableMail();
    await settingsPage.fillMailServerConfig({
      host: 'smtp.saved.test',
      password: 'hunter2',
      port: '2525',
      senderAddress: 'sender@example.org',
      username: 'saver'
    });

    // Turning mail on raised a success notification of its own, so only the response says this save landed.
    const saved = settingsPage.waitForMailSave();
    await settingsPage.mailSaveConfig.click();
    expect((await saved).ok()).toBe(true);

    // The reload proves the save reached the database, not merely component state. It reopens the
    // mail tab without a click, because the chosen tab is held in the address.
    await settingsPage.$ref.reload();
    await expect(settingsPage.tabPanel('mail')).toBeVisible();
    await settingsPage.enableMail();
    await expect(settingsPage.mailHost).toHaveValue('smtp.saved.test');
    await expect(settingsPage.mailUsername).toHaveValue('saver');
    await expect(settingsPage.mailPort).toHaveValue('2525');
    await expect(settingsPage.mailPassword).toHaveAttribute('type', 'password');
    await expect(settingsPage.mailPassword).not.toHaveValue('hunter2');
    await expect(settingsPage.$ref.locator('body')).not.toContainText('hunter2');
  });
});

test.describe('mail delivery', () => {
  test.beforeAll(async ({ api }) => {
    await api.setMailEnabled(true);
  });

  test.afterAll(async ({ api }) => {
    await api.setMailEnabled(false);
  });

  test('should show the email template and sending steps in the bulk assignment tutorial', async ({
    api,
    isolatedGroupManager,
    page
  }) => {
    const group = await isolatedGroupManager();
    await api.createSubject(group.id);
    await page.goto('/dashboard');
    await page.getByTestId('sidebar').getByTestId('user-dropup-trigger').click();
    await page.getByTestId('user-dropup-tutorial').click();
    await page.getByTestId('walkthrough-option-BULK_REMOTE_ASSIGNMENTS').click();
    await expect(page.getByTestId('walkthrough-picker')).toBeHidden();
    for (let step = 0; step < 4; step++) {
      await page.getByTestId('walkthrough-next').click();
    }
    const section = page.getByTestId('email-list-upload');
    await expect(section).toHaveAttribute('data-spotlight', 'true');
    await expect(section.getByTestId('email-list-download-template')).toBeVisible();
    await expect(section.getByTestId('email-list-download-template')).toContainText('(1)');
    await expect(page.getByTestId('walkthrough-card')).toContainText('Uploading addresses does not send email');
    await page.getByTestId('walkthrough-next').click();
    await page.getByTestId('walkthrough-back').click();
    await expect(section).toHaveAttribute('data-spotlight', 'true');
    await expect(section.getByTestId('email-list-download-template')).toBeVisible();
    for (let step = 0; step < 7; step++) {
      await page.getByTestId('walkthrough-next').click();
    }
    await expect(page.getByTestId('bulk-links-preview-email')).toHaveAttribute('data-spotlight', 'true');
    await expect(page.getByTestId('walkthrough-card')).not.toContainText('Retry Failed');
    await page.getByTestId('walkthrough-next').click();
    await expect(page.getByTestId('bulk-email-preview')).toHaveAttribute('data-spotlight', 'true');
    await expect(page.getByTestId('bulk-email-preview')).toBeVisible();
    await expect(page.getByTestId('walkthrough-card')).toContainText('Retry Failed');
    await page.getByTestId('walkthrough-close').click();
  });

  // The email template tutorial is offered only where mail is on, so this is the one block that can
  // walk it.
  test('should walk the email template tutorial, which only an instance that sends mail offers', async ({
    isolatedGroupManager,
    page
  }) => {
    await isolatedGroupManager();
    await page.goto('/dashboard');
    await page.getByTestId('sidebar').getByTestId('user-dropup-trigger').click();
    await page.getByTestId('user-dropup-tutorial').click();
    await page.getByTestId('walkthrough-option-EMAIL_TEMPLATES').click();
    await expect(page.getByTestId('walkthrough-picker')).toBeHidden();
    await page.getByTestId('walkthrough-next').click();
    // The first row of the list is the built-in message, which is what the step points at.
    const builtInRow = page.getByTestId('template-row').first();
    await expect(builtInRow).toHaveAttribute('data-spotlight', 'true');
    await expect(builtInRow).toContainText('Built-In');
    await expect(page.getByTestId('walkthrough-card')).toContainText('Set Default');
    await page.getByTestId('walkthrough-next').click();
    await expect(page.getByTestId('template-create-form')).toHaveAttribute('data-spotlight', 'true');
    await page.getByTestId('walkthrough-next').click();
    await expect(page.getByTestId('template-create-insert')).toHaveAttribute('data-spotlight', 'true');
    await expect(page.getByTestId('walkthrough-card')).toContainText('{{expiresAt}}');
    await page.getByTestId('walkthrough-next').click();
    await expect(page.getByTestId('template-create-submit')).toHaveAttribute('data-spotlight', 'true');
    // A group that has written no template of its own has neither row nor pencil, so the steps that
    // describe changing and deleting one are drawn rather than shown.
    await page.getByTestId('walkthrough-next').click();
    await expect(page.getByTestId('template-preview-edit')).toHaveAttribute('data-spotlight', 'true');
    await page.getByTestId('walkthrough-next').click();
    await expect(page.getByTestId('template-preview-edit-dialog')).toHaveAttribute('data-spotlight', 'true');
    await page.getByTestId('walkthrough-next').click();
    await expect(page.getByTestId('template-preview-delete')).toHaveAttribute('data-spotlight', 'true');
    await expect(page.getByTestId('walkthrough-card')).toContainText('Deleting a Template');
    await page.getByTestId('walkthrough-close').click();
    await expect(page.getByTestId('walkthrough-card')).toBeHidden();
  });

  test('should show the single assignment result and email panels without submitting an assignment', async ({
    isolatedGroupManager,
    page
  }) => {
    await isolatedGroupManager();
    await page.goto('/dashboard');
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/assignments')) {
        writes.push(request.url());
      }
    });
    await page.getByTestId('sidebar').getByTestId('user-dropup-trigger').click();
    await page.getByTestId('user-dropup-tutorial').click();
    await page.getByTestId('walkthrough-option-REMOTE_ASSIGNMENT').click();
    await expect(page.getByTestId('walkthrough-picker')).toBeHidden();
    for (let step = 0; step < 5; step++) {
      await page.getByTestId('walkthrough-next').click();
    }
    const preview = page.getByTestId('assignment-preview');
    await expect(preview).toHaveAttribute('data-spotlight', 'true');
    await expect(page.getByTestId('assignment-preview-qr').locator('canvas')).toBeVisible();
    await page.getByTestId('walkthrough-next').click();
    await expect(page.getByTestId('assignment-preview-email')).toBeVisible();
    await page.getByTestId('walkthrough-next').click();
    await expect(preview).toContainText('Send Anyway');
    await page.getByTestId('walkthrough-close').click();
    expect(writes).toEqual([]);
  });

  test.describe('admin mail settings', () => {
    test.use({ actingRole: 'ADMIN' });

    test('should report a failed connection test in the reader’s language, not raw SMTP prose', async ({
      getPageModel
    }) => {
      const settingsPage = await getPageModel('/admin/settings');
      await settingsPage.openTab('mail');

      await settingsPage.mailTestConnection.click();

      // `smtp.invalid.test` cannot resolve, so this exercises the whole failure path: nodemailer
      // error -> MailErrorCode -> localized copy. A raw driver message would leak "ENOTFOUND".
      const notification = settingsPage.$ref.getByText(/could not be found|check and reconfigure/i);
      await expect(notification.first()).toBeVisible({ timeout: 40_000 });
      await expect(settingsPage.$ref.locator('body')).not.toContainText('ENOTFOUND');
    });
  });

  test.describe('assignment email', () => {
    // Every admin reads the audit log and can download it whole, so it records the domain an
    // assignment link went to, never the participant's address.
    test('should record only a masked recipient in the audit log', async ({ api, uniqueId }) => {
      const recipient = `participant${uniqueId}@example.org`;
      const group = await api.createGroup();
      const assignment = await api.createAssignment({
        expiresAt: new Date(Date.now() + 86_400_000),
        groupId: group.id,
        instrumentId: await api.findInstrumentId('FORM'),
        subjectId: await api.createSubject(group.id)
      });

      const result = await api.sendAssignmentEmail(assignment.id, { language: 'en', recipient });
      expect(result.status).toBe('FAILED');

      const entries = await api.findAuditLogs('SEND_EMAIL');
      const entry = entries.find(({ metadata }) => metadata?.assignmentId === assignment.id);
      expect(entry?.metadata?.recipient).toBe('p***@example.org');
      expect(JSON.stringify(entries)).not.toContain(recipient);
    });

    // A failed delivery still returns the rendered message, so the link it carried can be read back.
    test('should email the link in the language the assignment was created in, whatever the email language', async ({
      api
    }) => {
      const group = await api.createGroup();
      const assignment = await api.createAssignment({
        expiresAt: new Date(Date.now() + 86_400_000),
        groupId: group.id,
        instrumentId: await api.findInstrumentId('FORM'),
        language: 'fr',
        subjectId: await api.createSubject(group.id)
      });
      expect(assignment.url).toMatch(/\?lang=fr$/);

      const result = await api.sendAssignmentEmail(assignment.id, { language: 'en', recipient: 'p@example.org' });
      expect(result.message).toContain(assignment.url);
      expect(result.message).not.toContain('lang=en');
    });
  });
});
