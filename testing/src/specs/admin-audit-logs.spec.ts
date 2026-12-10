import { ApiClient } from '../support/api-client';
import { ADMIN } from '../support/constants';
import { expect, test } from '../support/fixtures';

test.describe('admin audit logs', () => {
  test.use({ actingRole: 'ADMIN' });

  // `AUDITED_ACTIONS` (`packages/schemas/src/audit/audit.ts`) lists every pair the API writes, and
  // the filters below offer exactly those.
  test('should record a login, find it through the action filter and download the logs', async ({
    apiRequestContext,
    getPageModel
  }) => {
    // `getPageModel('ADMIN')` reuses a token cached once per worker (see `roleAccount` in fixtures.ts),
    // so it would not itself produce a fresh entry here. Logging in directly does.
    await ApiClient.login(apiRequestContext, { password: ADMIN.password, username: ADMIN.username });

    const auditLogsPage = await getPageModel('/admin/audit/logs');
    await expect(auditLogsPage.pageHeader).toContainText('Audit Logs');
    await auditLogsPage.filterBy('action', 'Sign In');

    await expect(auditLogsPage.filterButton('action')).toContainText('Sign In');
    await expect(auditLogsPage.$ref).toHaveURL(/action=LOGIN/);
    const firstRow = auditLogsPage.dataTable.getByTestId('data-table-row').first();
    await expect(firstRow).toContainText('User');
    await expect(firstRow.getByTestId('audit-log-action')).toHaveText('Sign In');

    const downloadPromise = auditLogsPage.$ref.waitForEvent('download');
    await auditLogsPage.downloadButton.click();
    expect((await downloadPromise).suggestedFilename()).toMatch(/^ODC_Audit_Logs_\d+\.json$/);
  });
});
