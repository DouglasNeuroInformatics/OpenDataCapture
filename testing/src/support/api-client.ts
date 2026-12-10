import type { $CreateAssignmentData, Assignment } from '@opendatacapture/schemas/assignment';
import { AUDIT_LOGS_MAX_PAGE_SIZE } from '@opendatacapture/schemas/audit';
import type { $AuditLog, $AuditLogAction, $AuditLogsPage } from '@opendatacapture/schemas/audit';
import type { $LoginCredentials } from '@opendatacapture/schemas/auth';
import type { Permissions } from '@opendatacapture/schemas/core';
import type { $CreateGroupData, $UpdateGroupData, Group } from '@opendatacapture/schemas/group';
import type { InstrumentInfo } from '@opendatacapture/schemas/instrument';
import type {
  $CreateInstrumentRecordData,
  InstrumentRecord,
  UploadInstrumentRecordsData
} from '@opendatacapture/schemas/instrument-records';
import { MAIL_CLIENT_TIMEOUT } from '@opendatacapture/schemas/mail';
import type { $SendAssignmentEmailData, EmailDeliveryResult } from '@opendatacapture/schemas/mail';
import type { $CreateSessionData, Session, SessionType } from '@opendatacapture/schemas/session';
import type { $CreateSubjectData } from '@opendatacapture/schemas/subject';
import type {
  $UpdateSubjectIdentificationSettingsData,
  SubjectIdentificationSettings
} from '@opendatacapture/schemas/subject-identification';
import type { $CreateUserData, $UpdateUserPermissionsData, User } from '@opendatacapture/schemas/user';
import type { APIRequestContext } from '@playwright/test';

import { E2E_MAIL_CONFIG, SEEDED_USER_PASSWORD } from './constants';
import { randomId } from './unique';

const API = '/api/v1';

type UploadRecord = UploadInstrumentRecordsData['records'][number];

/** Typed helper for seeding preconditions (groups, users) and authenticating over the API. */
export class ApiClient {
  private readonly request: APIRequestContext;
  private readonly token: string;

  constructor(request: APIRequestContext, token: string) {
    this.request = request;
    this.token = token;
  }

  static async login(request: APIRequestContext, credentials: $LoginCredentials): Promise<string> {
    const response = await request.post(`${API}/auth/login`, { data: credentials });
    if (!response.ok()) {
      throw new Error(`Login failed for '${credentials.username}' (${response.status()}): ${await response.text()}`);
    }
    const { accessToken } = (await response.json()) as { accessToken: string };
    return accessToken;
  }

  private get authHeaders() {
    return { Authorization: `Bearer ${this.token}` };
  }

  async archiveGroup(id: string): Promise<void> {
    await this.expectOk(
      this.request.patch(`${API}/groups/${id}/archive`, { headers: this.authHeaders }),
      `archive group '${id}'`
    );
  }

  async archiveUser(id: string): Promise<void> {
    await this.expectOk(
      this.request.patch(`${API}/users/${id}/archive`, { headers: this.authHeaders }),
      `archive user '${id}'`
    );
  }

  /** Creates a remote assignment through the single-assignment route the web app uses. */
  async createAssignment(data: $CreateAssignmentData): Promise<Assignment> {
    return this.expectJson<Assignment>(
      this.request.post(`${API}/assignments`, { data, headers: this.authHeaders }),
      201,
      'create assignment'
    );
  }

  /** Creates a group and grants it access to every available instrument, so seeded users can use them. */
  async createGroup(overrides: Partial<$CreateGroupData> = {}): Promise<Group> {
    const data: $CreateGroupData = { name: `Group ${randomId()}`, type: 'CLINICAL', ...overrides };
    const group = await this.expectJson<Group>(
      this.request.post(`${API}/groups`, { data, headers: this.authHeaders }),
      201,
      'create group'
    );
    await this.setAccessibleInstrumentIds(group.id, await this.getAccessibleInstrumentIds());
    return group;
  }

  /**
   * Stores an instrument bundle the way the playground uploads one, with the reduced token minted by
   * `GET /auth/create-instrument-token`. The id is derived from the bundle's internal name and
   * edition, so each bundle needs a name of its own. Groups created afterwards can use it.
   */
  async createInstrument(bundle: string): Promise<string> {
    const { accessToken } = await this.expectJson<{ accessToken: string }>(
      this.request.get(`${API}/auth/create-instrument-token`, { headers: this.authHeaders }),
      200,
      'mint an instrument token'
    );
    const instrument = await this.expectJson<{ id: string }>(
      this.request.post(`${API}/instruments`, {
        data: { bundle },
        headers: { Authorization: `Bearer ${accessToken}` }
      }),
      201,
      'create instrument'
    );
    return instrument.id;
  }

  /**
   * Creates one record against a session, the way the app does when an instrument is completed in a
   * sitting. Unlike {@link uploadRecords}, which always writes a RETROSPECTIVE session, this lets a
   * spec choose the collection method the record will report.
   */
  async createRecord(
    groupId: string,
    instrumentId: string,
    session: Session,
    data: $CreateInstrumentRecordData['data'],
    seriesInstrumentId?: string
  ): Promise<InstrumentRecord> {
    const body: $CreateInstrumentRecordData = {
      data,
      date: new Date(),
      groupId,
      instrumentId,
      seriesInstrumentId,
      sessionId: session.id,
      subjectId: session.subjectId
    };
    return this.expectJson<InstrumentRecord>(
      this.request.post(`${API}/instrument-records`, { data: body, headers: this.authHeaders }),
      201,
      'create instrument record'
    );
  }

  /** Assembles a series owned by the group, defaulting to the first two forms available, and returns its id. */
  async createSeries(groupId: string, title: string, items?: { edition: number; name: string }[]): Promise<string> {
    const resolvedItems =
      items ??
      (await this.getInstrumentInfo())
        .flatMap((info) => (info.kind === 'FORM' ? [{ edition: info.internal.edition, name: info.internal.name }] : []))
        .slice(0, 2);
    const result = await this.expectJson<{ instrumentId: string; outcome: 'created' }>(
      this.request.post(`${API}/instruments/series`, {
        data: { confirmDuplicate: true, details: { title }, groupId, items: resolvedItems, language: 'en' },
        headers: this.authHeaders
      }),
      201,
      'create series'
    );
    return result.instrumentId;
  }

  /**
   * Creates a session, and with it the subject it names. A subject seeded this way holds no
   * instrument records, which is what distinguishes it under the "with records only" filter.
   */
  async createSession(
    groupId: null | string,
    subjectData: $CreateSubjectData,
    type: SessionType = 'IN_PERSON'
  ): Promise<Session> {
    const data: $CreateSessionData = { date: new Date(), groupId, subjectData, type };
    return this.expectJson<Session>(
      this.request.post(`${API}/sessions`, { data, headers: this.authHeaders }),
      201,
      'create session'
    );
  }

  /** Enrols a new subject in a group the way the app does, by starting a session for it. */
  async createSubject(groupId: string): Promise<string> {
    const session = await this.createSession(groupId, { id: `subject_${randomId()}` });
    return session.subjectId;
  }

  /** Creates a user (GROUP_MANAGER by default) and returns the login credentials for it. */
  async createUser(overrides: Partial<$CreateUserData> = {}): Promise<{ credentials: $LoginCredentials; user: User }> {
    const username = overrides.username ?? `user_${randomId()}`;
    const password = overrides.password ?? SEEDED_USER_PASSWORD;
    const data: $CreateUserData = {
      basePermissionLevel: 'GROUP_MANAGER',
      firstName: 'Test',
      groupIds: [],
      lastName: 'User',
      ...overrides,
      password,
      username
    };
    const user = await this.expectJson<User>(
      this.request.post(`${API}/users`, { data, headers: this.authHeaders }),
      201,
      'create user'
    );
    return { credentials: { password, username }, user };
  }

  /** Reads a subject's assignments back as admin, to check whether a write by another role took effect. */
  async findAssignments(subjectId: string): Promise<Assignment[]> {
    return this.expectJson<Assignment[]>(
      this.request.get(`${API}/assignments`, { headers: this.authHeaders, params: { subjectId } }),
      200,
      `find the assignments of subject '${subjectId}'`
    );
  }

  /** The newest audit entries for one action, as the audit log page and its JSON download read them. */
  async findAuditLogs(action: $AuditLogAction): Promise<$AuditLog[]> {
    const { data } = await this.expectJson<$AuditLogsPage>(
      this.request.get(`${API}/audit/logs`, {
        headers: this.authHeaders,
        params: { action, limit: AUDIT_LOGS_MAX_PAGE_SIZE }
      }),
      200,
      `find the '${action}' audit logs`
    );
    return data;
  }

  /** Reads a group back as admin, to check whether a write by another role actually took effect. */
  async findGroupById(id: string): Promise<Group> {
    return this.expectJson<Group>(
      this.request.get(`${API}/groups/${id}`, { headers: this.authHeaders }),
      200,
      `find group '${id}'`
    );
  }

  /** The id of any instrument of this kind; every group from {@link createGroup} can use it. */
  async findInstrumentId(kind: InstrumentInfo['kind']): Promise<string> {
    const instruments = await this.getInstrumentInfo();
    const instrument = instruments.find((info) => info.kind === kind);
    if (!instrument) {
      throw new Error(`Expected an instrument of kind '${kind}' to be available`);
    }
    return instrument.id;
  }

  /** The id of a seeded instrument, looked up by the internal name its source file declares. */
  async findInstrumentIdByName(name: string): Promise<string> {
    const instruments = await this.expectJson<{ id: string; internal?: { name: string } }[]>(
      this.request.get(`${API}/instruments/info`, { headers: this.authHeaders }),
      200,
      'list instruments'
    );
    const instrument = instruments.find((candidate) => candidate.internal?.name === name);
    if (!instrument) {
      throw new Error(`No instrument named '${name}' among ${instruments.length} returned`);
    }
    return instrument.id;
  }

  /**
   * The id of a seeded instrument, looked up by its English title. A series has no internal name of
   * its own (its info carries `seriesItems` instead), so this is the lookup that reaches one.
   */
  async findInstrumentIdByTitle(title: string): Promise<string> {
    const instruments = await this.getInstrumentInfo();
    const instrument = instruments.find(({ details }) => {
      return (typeof details.title === 'string' ? details.title : details.title.en) === title;
    });
    if (!instrument) {
      throw new Error(`No instrument titled '${title}' among ${instruments.length} returned`);
    }
    return instrument.id;
  }

  /** A subject's records as admin, to check what a write by another origin (the gateway sync) stored. */
  async findRecordsBySubject(subjectId: string): Promise<InstrumentRecord[]> {
    return this.expectJson<InstrumentRecord[]>(
      this.request.get(`${API}/instrument-records`, { headers: this.authHeaders, params: { subjectId } }),
      200,
      `find the records of subject '${subjectId}'`
    );
  }

  /** Reads a user back as admin, to check what a write actually stored. */
  async findUserById(id: string): Promise<User> {
    return this.expectJson<User>(
      this.request.get(`${API}/users/${id}`, { headers: this.authHeaders }),
      200,
      `find user '${id}'`
    );
  }

  /** Emails an assignment's link through the route the web app's send form uses, waiting out the SMTP budget. */
  async sendAssignmentEmail(id: string, data: $SendAssignmentEmailData): Promise<EmailDeliveryResult> {
    return this.expectJson<EmailDeliveryResult>(
      this.request.post(`${API}/assignments/${id}/email`, {
        data,
        headers: this.authHeaders,
        timeout: MAIL_CLIENT_TIMEOUT
      }),
      201,
      `email assignment '${id}'`
    );
  }

  /**
   * Replaces the instruments a group may administer. The list is replaced wholesale, so the API
   * requires the revision it was composed against: read the group first rather than reusing a copy
   * from before an earlier write.
   */
  async setAccessibleInstrumentIds(groupId: string, accessibleInstrumentIds: string[]): Promise<void> {
    const group = await this.expectJson<Group>(
      this.request.get(`${API}/groups/${groupId}`, { headers: this.authHeaders }),
      200,
      `read group '${groupId}'`
    );
    await this.expectOk(
      this.request.patch(`${API}/groups/${groupId}`, {
        data: { accessibleInstrumentIds, expectedUpdatedAt: group.updatedAt },
        headers: this.authHeaders
      }),
      'grant instrument access'
    );
  }

  /**
   * Switch outgoing mail on or off instance-wide, (re)seeding {@link E2E_MAIL_CONFIG}. Every
   * caller must switch it back off — `isMailEnabled` is global, and leaving it on changes the UI
   * for every other spec.
   */
  async setMailEnabled(enabled: boolean): Promise<void> {
    await this.expectOk(
      this.request.patch(`${API}/mail/settings`, {
        data: { config: { enabled, ...E2E_MAIL_CONFIG } },
        headers: this.authHeaders
      }),
      `set mail enabled to ${enabled}`
    );
  }

  /**
   * Replaces a user's additional permissions with custom grants, removing any permission set they
   * held. Custom grants are not on the create schema, so seeding a user who holds any is
   * necessarily two calls.
   */
  async setUserPermissions(id: string, permissions: Permissions): Promise<User> {
    return this.putUserPermissions(id, { kind: 'custom', permissions });
  }

  /** Updates a group as admin, for settings a spec needs in place before a user signs in to it. */
  async updateGroup(id: string, data: $UpdateGroupData): Promise<Group> {
    return this.expectJson<Group>(
      this.request.patch(`${API}/groups/${id}`, { data, headers: this.authHeaders }),
      200,
      `update group '${id}'`
    );
  }

  /** Replaces the instance's subject identification settings as admin. */
  async updateSubjectIdentificationSettings(
    data: $UpdateSubjectIdentificationSettingsData
  ): Promise<SubjectIdentificationSettings> {
    return this.expectJson<SubjectIdentificationSettings>(
      this.request.put(`${API}/subjects/identification/settings`, { data, headers: this.authHeaders }),
      200,
      'update subject identification settings'
    );
  }

  /**
   * Bulk-creates one record per entry, and with them the subjects and sessions they name. Returns
   * the records the api reports created, which the upload contract scopes to this request alone.
   */
  async uploadRecords(
    groupId: string,
    instrumentId: string,
    records: UploadRecord[]
  ): Promise<{ subjectId: string }[]> {
    const data: UploadInstrumentRecordsData = { groupId, instrumentId, records };
    return this.expectJson<{ subjectId: string }[]>(
      this.request.post(`${API}/instrument-records/upload`, { data, headers: this.authHeaders }),
      201,
      'upload instrument records'
    );
  }

  private async expectJson<T>(
    pending: ReturnType<APIRequestContext['post']>,
    status: number,
    action: string
  ): Promise<T> {
    const response = await pending;
    if (response.status() !== status) {
      throw new Error(`Failed to ${action} (expected ${status}, got ${response.status()}): ${await response.text()}`);
    }
    return (await response.json()) as T;
  }

  private async expectOk(pending: ReturnType<APIRequestContext['patch']>, action: string): Promise<void> {
    const response = await pending;
    if (!response.ok()) {
      throw new Error(`Failed to ${action} (${response.status()}): ${await response.text()}`);
    }
  }

  private async getAccessibleInstrumentIds(): Promise<string[]> {
    const instruments = await this.getInstrumentInfo();
    return instruments.map((instrument) => instrument.id);
  }

  private async getInstrumentInfo(): Promise<InstrumentInfo[]> {
    return this.expectJson<InstrumentInfo[]>(
      this.request.get(`${API}/instruments/info`, { headers: this.authHeaders }),
      200,
      'list instruments'
    );
  }

  private async putUserPermissions(id: string, data: $UpdateUserPermissionsData): Promise<User> {
    return this.expectJson<User>(
      this.request.put(`${API}/users/${id}/permissions`, { data, headers: this.authHeaders }),
      200,
      `set permissions of user '${id}'`
    );
  }
}
