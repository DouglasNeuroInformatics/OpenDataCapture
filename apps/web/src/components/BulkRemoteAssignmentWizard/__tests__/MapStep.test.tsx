import React from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { generateSubjectHash } from '@opendatacapture/subject-utils';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BulkParseResult } from '@/utils/bulk-assignments';

import { MapStep } from '../MapStep';
import { captureUnhandledRejection } from './capture-unhandled-rejection';

import '@/services/i18n';

const idRows = [
  { first_name: 'Alice', subject_id: '001' },
  { first_name: 'Bob', subject_id: '002' }
];

const byId: BulkParseResult = {
  headers: ['subject_id', 'first_name'],
  mapping: { subject_id: 'subjectId' },
  mode: 'ID',
  preview: idRows,
  rows: idRows
};

const piiRows = [{ dob: '1979-08-12', first: 'Alice', last: 'Martin', sex: 'F' }];

const byPersonalInformation: BulkParseResult = {
  headers: ['first', 'last', 'dob', 'sex'],
  mapping: { dob: 'dateOfBirth', first: 'firstName', last: 'lastName', sex: 'sex' },
  mode: 'PII',
  preview: piiRows,
  rows: piiRows
};

const unmapped: BulkParseResult = { ...byId, mapping: {} };

/** The ids the fixtures resolve to, so a fixture row names a subject the group actually has. */
const knownSubjectIds = [
  'Depression_Clinic$001',
  'Depression_Clinic$002',
  'Depression_Clinic$Alice',
  'Depression_Clinic$Bob',
  await generateSubjectHash({
    dateOfBirth: new Date('1979-08-12T00:00:00.000Z'),
    firstName: 'Alice',
    lastName: 'Martin',
    sex: 'FEMALE'
  })
];

const renderMapStep = (parsed: BulkParseResult, ids: string[] = knownSubjectIds) => {
  const callbacks = { onBack: vi.fn(), onResolved: vi.fn(), onStepChange: vi.fn() };
  render(<MapStep groupName="Depression Clinic" knownSubjectIds={ids} parsed={parsed} {...callbacks} />);
  return callbacks;
};

const continueButton = () => screen.getByTestId<HTMLButtonElement>('bulk-confirm-mapping');

const openFieldSelect = (header: string) => {
  fireEvent.keyDown(screen.getByTestId(`bulk-map-select-${header}`), { key: 'Enter' });
};

const chooseField = async (header: string, label: string) => {
  openFieldSelect(header);
  fireEvent.click(await screen.findByRole('option', { name: label }));
};

describe('MapStep', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
  });

  afterEach(cleanup);

  it('should report how many rows were found, so the user can check the whole file was read', () => {
    renderMapStep(byId);
    expect(screen.getByText('Check that the columns were read correctly. 2 rows found.')).toBeTruthy();
  });

  it('should preview every cell of the parsed rows under its header', () => {
    renderMapStep(byId);
    const cells = [...screen.getByTestId('bulk-preview-table').querySelectorAll('tbody td')];
    expect(cells.map(({ textContent }) => textContent)).toEqual(['001', 'Alice', '002', 'Bob']);
  });

  // A file with many columns grew the mapping table until the Continue button sat below the fold,
  // so the frame is capped and scrolls within itself rather than lengthening the step.
  it('should cap the column mapping table and scroll it, so a wide file cannot push the step controls away', () => {
    renderMapStep(byId);
    const frame = screen.getByTestId('bulk-column-mapping');
    expect(frame.classList.contains('max-h-112')).toBe(true);
    expect(frame.classList.contains('overflow-y-auto')).toBe(true);
  });

  it('should badge a file with a subject ID column as identified by ID', () => {
    renderMapStep(byId);
    expect(screen.getByTestId('bulk-detected-mode').textContent).toBe('Subject ID');
  });

  it('should badge a file with complete personal information as such, and say it never leaves the browser', () => {
    renderMapStep(byPersonalInformation);
    expect(screen.getByTestId('bulk-detected-mode').textContent).toBe('Personal Information');
    expect(screen.getByText(/The personal information in this file is never sent\./)).toBeTruthy();
  });

  it('should disable continuing and show no badge until an identifying column is mapped', () => {
    renderMapStep(unmapped);
    expect(screen.queryByTestId('bulk-detected-mode')).toBeNull();
    expect(continueButton().disabled).toBe(true);
  });

  it('should show an unmapped column as not used', () => {
    renderMapStep(byId);
    expect(screen.getByTestId('bulk-map-select-first_name').textContent).toBe('Not Used');
  });

  it('should not offer a field another column has already claimed, so no field is mapped twice', async () => {
    renderMapStep(byId);
    openFieldSelect('first_name');
    const options = await screen.findAllByRole('option');
    expect(options.map(({ textContent }) => textContent)).toEqual([
      'Not Used',
      'First Name',
      'Last Name',
      'Date of Birth',
      'Sex at Birth',
      'Email'
    ]);
  });

  it('should still offer a column the field it currently holds', async () => {
    renderMapStep(byId);
    openFieldSelect('subject_id');
    expect(await screen.findByRole('option', { name: 'Subject ID' })).toBeTruthy();
  });

  it('should enable continuing once the user maps a subject ID column by hand', async () => {
    renderMapStep(unmapped);
    await chooseField('subject_id', 'Subject ID');
    expect(screen.getByTestId('bulk-map-select-subject_id').textContent).toBe('Subject ID');
    expect(continueButton().disabled).toBe(false);
  });

  it('should disable continuing when the user unmaps the only identifying column', async () => {
    renderMapStep(byId);
    await chooseField('subject_id', 'Not Used');
    expect(screen.getByTestId('bulk-map-select-subject_id').textContent).toBe('Not Used');
    expect(continueButton().disabled).toBe(true);
  });

  it('should resolve custom identifiers into their group-scoped form, since that is how they are stored', async () => {
    const { onResolved } = renderMapStep(byId);
    fireEvent.click(continueButton());
    await waitFor(() => {
      expect(onResolved).toHaveBeenCalledWith(['Depression_Clinic$001', 'Depression_Clinic$002'], idRows);
    });
  });

  it('should resolve with the mapping the user chose rather than the one detected on parse', async () => {
    const { onResolved } = renderMapStep({ ...byId, mapping: { first_name: 'subjectId' } });
    await chooseField('first_name', 'Not Used');
    await chooseField('subject_id', 'Subject ID');
    fireEvent.click(continueButton());
    await waitFor(() => {
      expect(onResolved).toHaveBeenCalledWith(['Depression_Clinic$001', 'Depression_Clinic$002'], idRows);
    });
  });

  it('should derive a subject hash from personal information in the browser', async () => {
    const { onResolved } = renderMapStep(byPersonalInformation);
    fireEvent.click(continueButton());
    await waitFor(() => expect(onResolved).toHaveBeenCalledWith([expect.stringMatching(/^[0-9a-f]{64}$/)], piiRows));
  });

  it('should list the rows that could not be resolved instead of continuing', async () => {
    const { onResolved } = renderMapStep({ ...byId, rows: [{ first_name: 'Alice', subject_id: '' }] });
    fireEvent.click(continueButton());
    expect((await screen.findByTestId('bulk-error-list')).textContent).toContain('Row 2: Missing subject ID');
    expect(onResolved).not.toHaveBeenCalled();
  });

  it('should keep the refusal on screen as it was when the columns are mapped again', async () => {
    renderMapStep({ ...byId, rows: [{ first_name: 'Alice', subject_id: 'nobody' }] });
    fireEvent.click(continueButton());
    const refusal = (await screen.findByTestId('bulk-error-list')).textContent;
    await chooseField('subject_id', 'Not Used');
    expect(screen.getByTestId('bulk-error-list').textContent).toBe(refusal);
  });

  it.each([
    ['unreadable', '', 'Fila 2: Falta el identificador del sujeto'],
    ['unknown', 'nobody', 'No se pudo asociar 1 fila con un sujeto de este grupo:Fila 2']
  ])('should reword a refusal of %s rows when the interface language changes', async (_, subjectId, message) => {
    renderMapStep({ ...byId, rows: [{ first_name: 'Alice', subject_id: subjectId }] });
    fireEvent.click(continueButton());
    const errorList = await screen.findByTestId('bulk-error-list');
    act(() => i18n.changeLanguage('es'));
    expect(errorList.textContent).toContain(message);
  });

  it('should warn about a row naming a subject the group does not have, rather than carry a stranger forward', async () => {
    const { onResolved } = renderMapStep(byId, ['Depression_Clinic$001']);
    fireEvent.click(continueButton());
    const errorList = await screen.findByTestId('bulk-error-list');
    expect(errorList.textContent).toContain('1 row could not be matched to a subject in this group');
    expect(errorList.textContent).toContain('Row 3');
    expect(onResolved).not.toHaveBeenCalled();
  });

  it('should say how to write an identifier that matched nothing, since the app may display it shortened', async () => {
    renderMapStep(byId, ['Depression_Clinic$001-A', 'Depression_Clinic$002']);
    fireEvent.click(continueButton());
    const errorList = await screen.findByTestId('bulk-error-list');
    expect(errorList.textContent).toContain('Row 2');
    expect(errorList.textContent).toContain('Write a custom identifier in full');
  });

  it('should not say how to write an identifier for a file of personal information, which holds none', async () => {
    renderMapStep(byPersonalInformation, []);
    fireEvent.click(continueButton());
    const errorList = await screen.findByTestId('bulk-error-list');
    expect(errorList.textContent).toContain('1 row could not be matched to a subject in this group');
    expect(errorList.textContent).not.toContain('custom identifier');
  });

  it('should continue with the rows it can place once the user asks for the rest to be left out', async () => {
    const { onResolved } = renderMapStep(byId, ['Depression_Clinic$001']);
    fireEvent.click(continueButton());
    await screen.findByTestId('bulk-error-list');
    fireEvent.click(screen.getByTestId('bulk-skip-unplaceable'));
    fireEvent.click(continueButton());
    // Only Alice's row travels on, and it travels with the id it resolved to.
    await waitFor(() => expect(onResolved).toHaveBeenCalledWith(['Depression_Clinic$001'], [idRows[0]]));
  });

  it('should name an ambiguous identifier as ambiguous, since the file is too short rather than wrong', async () => {
    const digest = 'a'.repeat(64);
    const { onResolved } = renderMapStep(
      { ...byId, preview: [{ subject_id: 'aaaaaaaaa' }], rows: [{ subject_id: 'aaaaaaaaa' }] },
      [digest, `${'a'.repeat(63)}b`]
    );
    fireEvent.click(continueButton());
    const errorList = await screen.findByTestId('bulk-error-list');
    expect(errorList.textContent).toContain('matching more than one subject in this group');
    expect(onResolved).not.toHaveBeenCalled();
  });

  it('should refuse to continue when skipping would leave no rows at all', async () => {
    const { onResolved } = renderMapStep(byId, []);
    fireEvent.click(continueButton());
    await screen.findByTestId('bulk-error-list');
    fireEvent.click(screen.getByTestId('bulk-skip-unplaceable'));
    fireEvent.click(continueButton());
    await waitFor(() => {
      expect(screen.getByTestId('bulk-error-list').textContent).toContain('there is nothing to assign');
    });
    expect(onResolved).not.toHaveBeenCalled();
  });

  it('should render the refusal below the mapping, so it sits directly above Continue', async () => {
    renderMapStep({ ...byId, rows: [{ first_name: 'Alice', subject_id: '' }] });
    fireEvent.click(continueButton());
    const errorList = await screen.findByTestId('bulk-error-list');
    const mapping = screen.getByTestId('bulk-column-mapping');
    expect(mapping.compareDocumentPosition(errorList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('should rethrow an unexpected error rather than show it as a mapping problem, so it is never swallowed', async () => {
    const { onResolved } = renderMapStep(byId);
    const unexpected = new Error('unexpected');
    onResolved.mockImplementation(() => {
      throw unexpected;
    });
    await expect(captureUnhandledRejection(() => fireEvent.click(continueButton()))).resolves.toBe(unexpected);
    expect(screen.queryByTestId('bulk-error-list')).toBeNull();
  });

  it('should go back when the back button is pressed', () => {
    const { onBack } = renderMapStep(byId);
    fireEvent.click(screen.getByText('Back'));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
