import { ConfigService, getModelToken, LoggingService } from '@douglasneuroinformatics/libnest';
import type { Model } from '@douglasneuroinformatics/libnest';
import { MockFactory } from '@douglasneuroinformatics/libnest/testing';
import type { MockedInstance } from '@douglasneuroinformatics/libnest/testing';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { UpdateMailConfigData } from '@opendatacapture/schemas/mail';
import { createTransport } from 'nodemailer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { decryptSecret, encryptSecret } from '@/core/secret-cipher';

import { MailService } from '../mail.service';

vi.mock('nodemailer', () => ({ createTransport: vi.fn() }));

const SECRET_KEY = 'test-secret-key';

/** The shape of the Prisma update this service issues, narrowed for assertions. */
type PersistedUpdate = { data: { mailConfig: { set: { password: string } } } };

/** What Mongo holds: everything as configured, but with the password encrypted at rest. */
const stored = (config: UpdateMailConfigData, password = 'secret') => ({
  ...config,
  password: encryptSecret(password, SECRET_KEY)
});

const validConfig: UpdateMailConfigData = {
  enabled: true,
  encryption: 'starttls',
  host: 'smtp.example.org',
  password: 'secret',
  port: 587,
  senderAddress: 'noreply@example.org',
  senderName: 'ODC',
  username: 'user'
};

const newUserArgs = {
  email: 'u@x.org',
  firstName: 'Jane',
  group: 'G',
  lastName: 'Doe',
  url: 'https://x',
  username: 'jdoe'
};

describe('MailService', () => {
  let loggingService: MockedInstance<LoggingService>;
  let mailService: MailService;
  let setupStateModel: MockedInstance<Model<'SetupState'>>;
  let transporter: { sendMail: Mock; verify: Mock };

  /** The password as it would come back out of the database. */
  const persistedPassword = () => {
    const [update] = setupStateModel.update.mock.lastCall ?? [];
    return decryptSecret((update as PersistedUpdate).data.mailConfig.set.password, SECRET_KEY);
  };

  beforeEach(async () => {
    // `createTransport` is a module-level mock, so its call history outlives the testing module.
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        MailService,
        MockFactory.createForModelToken(getModelToken('SetupState')),
        MockFactory.createForService(ConfigService),
        MockFactory.createForService(LoggingService)
      ]
    }).compile();
    moduleRef.get<MockedInstance<ConfigService>>(ConfigService).getOrThrow.mockReturnValue(SECRET_KEY);
    loggingService = moduleRef.get(LoggingService);
    setupStateModel = moduleRef.get(getModelToken('SetupState'));
    mailService = moduleRef.get(MailService);
    transporter = { sendMail: vi.fn().mockResolvedValue({}), verify: vi.fn().mockResolvedValue(true) };
    (createTransport as Mock).mockReturnValue(transporter);
  });

  // A config that stops validating must not silently mute all mail.
  describe('a stored configuration that no longer parses', () => {
    it('throws rather than reporting mail as unconfigured', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: { ...stored(validConfig), port: 'not-a-port' } });
      await expect(mailService.getSettings()).rejects.toThrow('The stored mail configuration is invalid');
    });
  });

  // Two empty objects are truthy, so `body && subject` alone would persist an empty template.
  describe('an empty stored new-user template', () => {
    it('falls back to the built-in default rather than sending an empty message', async () => {
      setupStateModel.findFirst.mockResolvedValue({ newUserEmailTemplate: { body: {}, subject: {} } });
      const { newUserEmailTemplate } = await mailService.getSettings();
      expect(newUserEmailTemplate.subject.en).toBeTruthy();
      expect(newUserEmailTemplate.body.en).toContain('{{username}}');
    });
  });

  describe('getSettings', () => {
    it('strips the password and exposes a has-flag', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const settings = await mailService.getSettings();
      expect(settings.config).toMatchObject({ hasPassword: true, host: 'smtp.example.org' });
      expect(settings.config).not.toHaveProperty('password');
    });

    it('returns null config and a default template when nothing is stored', async () => {
      setupStateModel.findFirst.mockResolvedValue(null);
      const settings = await mailService.getSettings();
      expect(settings.config).toBeNull();
      expect(settings.newUserEmailTemplate.subject).toBeTruthy();
    });

    // Otherwise a rotated SECRET_KEY locks the admin out of the one page that could fix it.
    it('still returns the settings when the stored password no longer decrypts', async () => {
      setupStateModel.findFirst.mockResolvedValue({
        mailConfig: { ...validConfig, password: encryptSecret('secret', 'rotated-key') }
      });
      const settings = await mailService.getSettings();
      expect(settings.config).toMatchObject({ hasPassword: true, host: 'smtp.example.org' });
    });
  });

  describe('updateSettings', () => {
    it('throws before setup is complete', async () => {
      setupStateModel.findFirst.mockResolvedValue({ isSetup: false });
      await expect(mailService.updateSettings({ config: { ...validConfig } })).rejects.toBeInstanceOf(
        ServiceUnavailableException
      );
    });

    it('keeps the stored password when the update omits it for the same server', async () => {
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true, mailConfig: stored(validConfig) });
      await mailService.updateSettings({ config: { ...validConfig, password: undefined } });
      expect(persistedPassword()).toBe('secret');
    });

    // `''` must behave exactly like an omitted password, so a client sending the blank form
    // field back cannot silently erase the credential.
    it('keeps the stored password when the update sends an empty string for the same server', async () => {
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true, mailConfig: stored(validConfig) });
      await mailService.updateSettings({ config: { ...validConfig, password: '' } });
      expect(persistedPassword()).toBe('secret');
    });

    // The write path must never depend on decrypting the old secret, or a rotated SECRET_KEY
    // would make it impossible to ever set a working password again.
    it('accepts a new password even when the stored one no longer decrypts', async () => {
      setupStateModel.findFirst.mockResolvedValue({
        id: '1',
        isSetup: true,
        mailConfig: { ...validConfig, password: encryptSecret('secret', 'rotated-key') }
      });
      await mailService.updateSettings({ config: { ...validConfig, password: 'new-secret' } });
      expect(persistedPassword()).toBe('new-secret');
    });

    // A Mongo dump must not yield a working mail credential.
    it('encrypts the password before it reaches the database', async () => {
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true, mailConfig: stored(validConfig) });
      await mailService.updateSettings({ config: { ...validConfig, password: 'new-secret' } });
      const [update] = setupStateModel.update.mock.lastCall ?? [];
      const written = (update as PersistedUpdate).data.mailConfig.set.password;
      expect(written).not.toBe('new-secret');
      expect(written).not.toContain('new-secret');
      expect(decryptSecret(written, SECRET_KEY)).toBe('new-secret');
    });

    // Inheriting across servers would let the stored secret be aimed at a host the admin chose;
    // blanking it instead would silently break a working configuration on an unrelated edit.
    it('refuses to save a different host without a password rather than inheriting or blanking it', async () => {
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true, mailConfig: stored(validConfig) });
      await expect(
        mailService.updateSettings({
          config: { ...validConfig, host: 'smtp.attacker.example', password: undefined }
        })
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(setupStateModel.update).not.toHaveBeenCalled();
    });

    it('keeps the stored password when only a non-server field changes', async () => {
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true, mailConfig: stored(validConfig) });
      await mailService.updateSettings({
        config: { ...validConfig, password: undefined, senderName: 'New Name' }
      });
      expect(persistedPassword()).toBe('secret');
      expect(setupStateModel.update.mock.lastCall?.[0]).toMatchObject({
        data: { mailConfig: { set: { senderName: 'New Name' } } }
      });
    });

    it('saves only the new-user template when no configuration is sent, leaving the stored one untouched', async () => {
      const template = { body: { en: 'Welcome {{username}}' }, subject: { en: 'Welcome' } };
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true, mailConfig: stored(validConfig) });
      setupStateModel.update.mockResolvedValue({ mailConfig: stored(validConfig), newUserEmailTemplate: template });

      const settings = await mailService.updateSettings({ newUserEmailTemplate: template });

      expect(setupStateModel.update).toHaveBeenCalledWith({
        data: { newUserEmailTemplate: { set: template } },
        where: { id: '1' }
      });
      expect(settings.newUserEmailTemplate).toEqual(template);
    });

    it('stores a missing sender name as null, so it reads back the same as an explicit blank', async () => {
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true, mailConfig: stored(validConfig) });
      await mailService.updateSettings({ config: { ...validConfig, senderName: undefined } });
      expect(setupStateModel.update.mock.lastCall?.[0]).toMatchObject({
        data: { mailConfig: { set: { senderName: null } } }
      });
    });

    it('refuses a configuration without a password when none has ever been stored', async () => {
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true });
      await expect(
        mailService.updateSettings({ config: { ...validConfig, password: undefined } })
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    // Same host, but downgrading encryption would otherwise reuse the password in the clear.
    it('refuses to reuse the stored password when the encryption changes', async () => {
      setupStateModel.findFirst.mockResolvedValue({ id: '1', isSetup: true, mailConfig: stored(validConfig) });
      await expect(
        mailService.updateSettings({ config: { ...validConfig, encryption: 'none', password: undefined } })
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('test', () => {
    it('returns success when the connection verifies', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      expect(await mailService.test({})).toEqual({ success: true });
      expect(transporter.verify).toHaveBeenCalled();
    });

    it('returns a friendly error when verification fails', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      transporter.verify.mockRejectedValueOnce({ code: 'EAUTH' });
      const result = await mailService.test({});
      expect(result.success).toBe(false);
      expect(result.error).toBe('AUTHENTICATION_FAILED');
    });

    it('delivers a message when a recipient is supplied', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.test({ recipient: 'p@x.org' });
      expect(result).toEqual({ success: true });
      expect(transporter.sendMail).toHaveBeenCalled();
    });

    // Otherwise the stored credential could be read back off an SMTP AUTH to a chosen host.
    it('refuses to connect to a different host without being given that host’s password', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.test({
        config: { ...validConfig, host: 'smtp.attacker.example', password: undefined }
      });
      expect(result.success).toBe(false);
      // The credentials are fine — the admin has to re-enter the password, and the code says so.
      expect(result.error).toBe('PASSWORD_REQUIRED');
      expect(createTransport).not.toHaveBeenCalled();
    });

    it('reports an error rather than throwing when the stored password no longer decrypts', async () => {
      setupStateModel.findFirst.mockResolvedValue({
        mailConfig: { ...validConfig, password: encryptSecret('secret', 'rotated-key') }
      });
      const result = await mailService.test({});
      expect(result.success).toBe(false);
      expect(result.error).toBe('UNKNOWN');
    });

    it('tests unsaved settings with the password they were given', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.test({ config: { ...validConfig, password: 'typed-secret' } });
      expect(result).toEqual({ success: true });
      expect(createTransport).toHaveBeenCalledWith(
        expect.objectContaining({ auth: { pass: 'typed-secret', user: 'user' } })
      );
    });

    it('tests unsaved settings for the same server with the decrypted stored password', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      await mailService.test({ config: { ...validConfig, password: undefined, senderName: 'New Name' } });
      expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ auth: { pass: 'secret', user: 'user' } }));
    });

    it('authenticates with an empty password when the stored server needs none', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: { ...validConfig, password: '' } });
      await mailService.test({});
      expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ auth: { pass: '', user: 'user' } }));
    });

    it('reports when mail has not been configured', async () => {
      setupStateModel.findFirst.mockResolvedValue(null);
      expect(await mailService.test({})).toMatchObject({ success: false });
    });
  });

  describe('sendNewUserEmail', () => {
    it('is DISABLED (with a copy-pasteable message) when mail is off', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: { ...stored(validConfig), enabled: false } });
      const result = await mailService.sendNewUserEmail(newUserArgs);
      expect(result.status).toBe('DISABLED');
      expect(result.message).toContain('Jane');
    });

    it('is NO_RECIPIENT when enabled but the user has no email', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendNewUserEmail({ ...newUserArgs, email: null });
      expect(result.status).toBe('NO_RECIPIENT');
    });

    it('is SENT when delivery succeeds', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendNewUserEmail(newUserArgs);
      expect(result.status).toBe('SENT');
      expect(transporter.sendMail).toHaveBeenCalled();
    });

    it('never includes a password in the rendered message', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendNewUserEmail(newUserArgs);
      expect(result.message).not.toMatch(/password:/i);
      expect(result.message).not.toMatch(/\{\{password\}\}/);
    });

    it('sends the stored new-user template in place of the built-in default', async () => {
      setupStateModel.findFirst.mockResolvedValue({
        mailConfig: stored(validConfig),
        newUserEmailTemplate: { body: { en: 'Hi {{firstName}}' }, subject: { en: 'Your account' } }
      });
      const result = await mailService.sendNewUserEmail(newUserArgs);
      expect(result.message).toBe('Hi Jane');
      expect(transporter.sendMail.mock.lastCall?.[0]).toMatchObject({ subject: 'Your account' });
    });

    // A template whose subject has no content would send a blank subject line.
    it('falls back to the built-in default when the stored subject has no content', async () => {
      setupStateModel.findFirst.mockResolvedValue({
        mailConfig: stored(validConfig),
        newUserEmailTemplate: { body: { en: 'Hi {{firstName}}' }, subject: { en: '' } }
      });
      const result = await mailService.sendNewUserEmail(newUserArgs);
      expect(result.message).toContain('jdoe');
    });

    it('renders the French content when language is fr', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendNewUserEmail({ ...newUserArgs, language: 'fr' });
      expect(result.status).toBe('SENT');
      expect(result.message).toContain('Bonjour');
    });

    it('is FAILED with a friendly error when delivery throws', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      transporter.sendMail.mockRejectedValueOnce({ code: 'ECONNREFUSED' });
      const result = await mailService.sendNewUserEmail(newUserArgs);
      expect(result.status).toBe('FAILED');
      expect(result.error).toBe('CONNECTION_REFUSED');
    });

    it('is FAILED rather than throwing when the stored password no longer decrypts', async () => {
      setupStateModel.findFirst.mockResolvedValue({
        mailConfig: { ...validConfig, password: encryptSecret('secret', 'rotated-key') }
      });
      const result = await mailService.sendNewUserEmail(newUserArgs);
      expect(result.status).toBe('FAILED');
      expect(result.message).toContain('Jane');
    });

    // The caller has already created the user, so even a mail state that cannot be read must
    // come back as a result with a copy-pasteable message, never as a thrown error.
    it('is FAILED with the default message rather than throwing when the stored configuration is invalid', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: { ...stored(validConfig), port: 'not-a-port' } });
      const result = await mailService.sendNewUserEmail(newUserArgs);
      expect(result.status).toBe('FAILED');
      expect(result.message).toContain('jdoe');
    });
  });

  describe('sendAssignmentEmail', () => {
    const template = (body: string) => ({ body: { en: body }, subject: { en: 'Assignment' } });

    const assignmentArgs = {
      language: 'en' as const,
      links: [{ expiresAt: new Date('2026-01-01T12:00:00.000Z'), url: 'https://assign' }],
      recipient: 'p@x.org',
      template: template('Link: {{url}}')
    };

    // The rendered message still comes back so the clinician can send it by hand.
    it('is DISABLED without attempting delivery when mail is off', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: { ...stored(validConfig), enabled: false } });
      const result = await mailService.sendAssignmentEmail(assignmentArgs);
      expect(result.status).toBe('DISABLED');
      expect(result.message).toContain('https://assign');
      expect(transporter.sendMail).not.toHaveBeenCalled();
    });

    it('is FAILED with a code when delivery throws', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      transporter.sendMail.mockRejectedValueOnce({ code: 'EAUTH' });
      const result = await mailService.sendAssignmentEmail(assignmentArgs);
      expect(result.status).toBe('FAILED');
      expect(result.error).toBe('AUTHENTICATION_FAILED');
    });

    // SMTP servers echo the rejected address back, so masking only the recipient would still log it.
    it('logs a failed delivery with the recipient masked, including where the SMTP error echoes it', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      transporter.sendMail.mockRejectedValueOnce(
        new Error('550 5.1.1 <participant@x.org>: Recipient address rejected')
      );
      await mailService.sendAssignmentEmail({ ...assignmentArgs, recipient: 'participant@x.org' });
      expect(loggingService.error).toHaveBeenCalledWith(expect.stringContaining('<p***@x.org>'));
      expect(loggingService.error).not.toHaveBeenCalledWith(expect.stringContaining('participant@x.org'));
    });

    it('substitutes url/expiresAt and sends when enabled', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendAssignmentEmail({
        ...assignmentArgs,
        template: template('Link: {{url}} (expires {{expiresAt}})')
      });
      expect(result.status).toBe('SENT');
      expect(result.message).toContain('Link: https://assign (expires ');
    });

    // Truncating to a bare UTC date shifts the day for anyone west of UTC.
    it('renders the expiry with a time rather than a bare date', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendAssignmentEmail({
        ...assignmentArgs,
        template: template('{{url}} expires {{expiresAt}}')
      });
      expect(result.message).not.toContain('2026-01-01');
      expect(result.message).toMatch(/\d{1,2}:\d{2}/);
    });

    it('renders the French body when language is fr', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendAssignmentEmail({
        ...assignmentArgs,
        language: 'fr',
        template: { body: { en: 'Link {{url}}', fr: 'Lien {{url}}' }, subject: { en: 'Assignment', fr: 'Évaluation' } }
      });
      expect(result.status).toBe('SENT');
      expect(result.message).toContain('Lien');
      expect(transporter.sendMail.mock.lastCall?.[0]).toMatchObject({ subject: 'Évaluation' });
    });

    it('appends the link when the template body omits {{url}}', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendAssignmentEmail({
        ...assignmentArgs,
        links: [{ expiresAt: new Date('2026-01-01T12:00:00.000Z'), url: 'https://assign/xyz' }],
        template: template('Please complete your assignment.')
      });
      expect(result.status).toBe('SENT');
      expect(result.message).toContain('https://assign/xyz');
    });

    it('lists every link in one message, so a recipient with a battery is asked once', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendAssignmentEmail({
        ...assignmentArgs,
        links: [
          { expiresAt: new Date('2026-01-01T12:00:00.000Z'), url: 'https://assign/one' },
          { expiresAt: new Date('2026-02-01T12:00:00.000Z'), url: 'https://assign/two' }
        ]
      });
      expect(result.status).toBe('SENT');
      expect(result.message).toContain('Link: https://assign/one\nhttps://assign/two');
      expect(transporter.sendMail).toHaveBeenCalledOnce();
    });

    it('appends every link when the template body omits {{url}}', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendAssignmentEmail({
        ...assignmentArgs,
        links: [
          { expiresAt: new Date('2026-01-01T12:00:00.000Z'), url: 'https://assign/one' },
          { expiresAt: new Date('2026-02-01T12:00:00.000Z'), url: 'https://assign/two' }
        ],
        template: template('Please complete your assignments.')
      });
      expect(result.message).toContain('https://assign/one');
      expect(result.message).toContain('https://assign/two');
    });

    // The recipient has to act by the soonest of them, so a later expiry must not be advertised.
    it('renders the soonest expiry when the links expire on different dates', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendAssignmentEmail({
        ...assignmentArgs,
        links: [
          { expiresAt: new Date('2027-06-01T12:00:00.000Z'), url: 'https://assign/late' },
          { expiresAt: new Date('2026-03-04T12:00:00.000Z'), url: 'https://assign/soon' }
        ],
        template: template('{{url}} expires {{expiresAt}}')
      });
      expect(result.message).toContain('2026');
      expect(result.message).not.toContain('2027');
    });

    it('renders the soonest expiry in the time zone that link was given, not that of another link', async () => {
      setupStateModel.findFirst.mockResolvedValue({ mailConfig: stored(validConfig) });
      const result = await mailService.sendAssignmentEmail({
        ...assignmentArgs,
        links: [
          {
            expiresAt: new Date('2030-01-16T04:59:59.999Z'),
            expiryTimeZone: 'America/Toronto',
            url: 'https://assign/late'
          },
          { expiresAt: new Date('2030-01-15T14:59:59.999Z'), expiryTimeZone: 'Asia/Tokyo', url: 'https://assign/soon' }
        ],
        template: template('{{url}} expires {{expiresAt}}')
      });
      expect(result.message).toContain('expires January 15, 2030 at 11:59 PM GMT+9');
    });
  });
});
