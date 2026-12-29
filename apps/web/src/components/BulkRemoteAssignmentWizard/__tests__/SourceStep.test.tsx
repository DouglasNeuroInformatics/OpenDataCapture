import React from 'react';

import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { Subject } from '@opendatacapture/schemas/subject';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BulkParseFailure, parseWorkbook } from '@/utils/bulk-assignments';
import type { BulkParseError, BulkParseResult } from '@/utils/bulk-assignments';

import { SourceStep } from '../SourceStep';
import { captureUnhandledRejection } from './capture-unhandled-rejection';

import type { SourceMode } from '../types';

import '@/services/i18n';

vi.mock('@/utils/bulk-assignments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/bulk-assignments')>()),
  parseWorkbook: vi.fn()
}));

const subject = (id: string, overrides: Partial<Pick<Subject, 'dateOfBirth' | 'sex'>> = {}): Subject => ({
  createdAt: new Date(2026, 0, 1),
  dateOfBirth: null,
  firstName: null,
  groupIds: ['group-1'],
  id,
  lastName: null,
  sex: null,
  updatedAt: new Date(2026, 0, 1),
  ...overrides
});

const subjects = [
  subject('Depression_Clinic$002', { dateOfBirth: new Date(1990, 4, 3), sex: 'FEMALE' }),
  subject('Depression_Clinic$001', { sex: 'MALE' }),
  subject('c'.repeat(64))
];

const NO_SHEETS_ERROR: BulkParseError = {
  message: {
    en: 'The workbook contains no sheets.',
    es: 'El libro de Excel no contiene ninguna hoja.',
    fr: 'Le classeur ne contient aucune feuille.'
  }
};

const workbookResult: BulkParseResult = {
  headers: ['subject_id'],
  mapping: { subject_id: 'subjectId' },
  mode: 'ID',
  preview: [{ subject_id: '001' }],
  rows: [{ subject_id: '001' }]
};

// The tab lives in the wizard, so the harness holds it on the component's behalf exactly as the
// wizard does and the mode switches in a test the way it does in the app.
type HarnessProps = Omit<
  React.ComponentProps<typeof SourceStep>,
  'mode' | 'onModeChange' | 'onPastedChange' | 'pasted'
>;

// The tab and the pasted text live in the wizard, so the harness holds them on the component's
// behalf exactly as the wizard does and both behave in a test the way they do in the app.
const Harness = (props: HarnessProps) => {
  const [mode, setMode] = React.useState<SourceMode>('SELECT');
  const [pasted, setPasted] = React.useState('');
  return <SourceStep mode={mode} pasted={pasted} onModeChange={setMode} onPastedChange={setPasted} {...props} />;
};

const renderSourceStep = (props: Partial<HarnessProps> = {}) => {
  const callbacks = {
    onBack: vi.fn(),
    onEmailsChange: vi.fn(),
    onParsed: vi.fn(),
    onSelectedChange: vi.fn(),
    onStepChange: vi.fn(),
    onSubjectsSelected: vi.fn()
  };
  render(
    <Harness
      emails={{}}
      groupName="Depression Clinic"
      isMailEnabled={false}
      selectedIds={[]}
      subjectIdDisplayLength={9}
      subjects={subjects}
      {...callbacks}
      {...props}
    />
  );
  return callbacks;
};

const switchTo = (mode: 'FILE' | 'PASTE' | 'SELECT') => {
  fireEvent.mouseDown(screen.getByTestId(`bulk-source-mode-${mode}`));
};

// The table is not exposed to the accessibility tree until it has measured its container, which
// happy-dom never does, so rows are reached through their test ids rather than by role.
const pickerRowLabels = () => {
  return screen
    .getAllByTestId('data-table-row')
    .map((row) => row.querySelector('[role="checkbox"]')!.getAttribute('aria-label'));
};

const rowCheckbox = (subjectId: string) => screen.getByTestId(`bulk-select-subject-${subjectId}`);

const pickerRow = (subjectId: string) => rowCheckbox(subjectId).closest<HTMLElement>('[data-testid="data-table-row"]')!;

const sortHeader = (label: string) => screen.getByText(label).closest('button')!;

const search = (value: string) => {
  fireEvent.change(screen.getByTestId('data-table-search-bar').querySelector('input')!, {
    target: { value }
  });
};

const dropFile = (file: File) => {
  fireEvent.change(screen.getByTestId('bulk-source-step').querySelector('input[type="file"]')!, {
    target: { files: [file] }
  });
};

const csvFile = (content: string) => new File([content], 'subjects.csv', { type: 'text/csv' });

const oversizedFile = (name: string) => new File([new Uint8Array(5_000_001)], name);

const workbookFile = () => {
  return new File(['workbook'], 'subjects.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
};

describe('SourceStep', () => {
  beforeEach(() => {
    i18n.changeLanguage('en');
    vi.mocked(parseWorkbook).mockReset();
  });

  afterEach(cleanup);

  describe('selecting subjects', () => {
    it('should list identifiers unscoped and truncated to the group display length, as elsewhere in the app', () => {
      renderSourceStep();
      expect(pickerRowLabels()).toEqual(['002', '001', 'ccccccccc']);
    });

    it('should show date of birth and sex beside each subject, since a digest identifies nobody on sight', () => {
      renderSourceStep();
      expect(pickerRow('Depression_Clinic$002').textContent).toContain('1990-05-03');
      expect(pickerRow('Depression_Clinic$002').textContent).toContain('Female');
      expect(pickerRow('Depression_Clinic$001').textContent).toContain('Male');
    });

    it('should show missing demographics as null rather than blank', () => {
      renderSourceStep();
      expect(pickerRow('c'.repeat(64)).textContent).toContain('ccccccccc');
      expect(pickerRow('c'.repeat(64)).textContent).toContain('Not Recorded');
    });

    it('should say so when the group has no subjects instead of rendering an empty table', () => {
      renderSourceStep({ subjects: [] });
      expect(screen.getByText('This group has no subjects.')).toBeTruthy();
      expect(screen.queryByTestId('bulk-subject-picker')).toBeNull();
    });

    it('should add a subject to the selection when its row is clicked', () => {
      const { onSelectedChange } = renderSourceStep({ selectedIds: ['Depression_Clinic$001'] });
      fireEvent.click(pickerRow('Depression_Clinic$002'));
      expect(onSelectedChange).toHaveBeenCalledWith(['Depression_Clinic$001', 'Depression_Clinic$002']);
    });

    it('should remove a selected subject when its row is clicked again', () => {
      const { onSelectedChange } = renderSourceStep({ selectedIds: ['Depression_Clinic$001'] });
      fireEvent.click(pickerRow('Depression_Clinic$001'));
      expect(onSelectedChange).toHaveBeenCalledWith([]);
    });

    it('should toggle a subject from its checkbox', () => {
      const { onSelectedChange } = renderSourceStep();
      fireEvent.click(rowCheckbox('Depression_Clinic$002'));
      expect(onSelectedChange).toHaveBeenLastCalledWith(['Depression_Clinic$002']);
    });

    it('should tick the checkbox of every subject already held by the wizard', () => {
      renderSourceStep({ selectedIds: ['Depression_Clinic$001'] });
      expect(rowCheckbox('Depression_Clinic$001').getAttribute('aria-checked')).toBe('true');
      expect(rowCheckbox('Depression_Clinic$002').getAttribute('aria-checked')).toBe('false');
    });

    it('should select every shown subject from the header checkbox, keeping those already selected', () => {
      const { onSelectedChange } = renderSourceStep({ selectedIds: ['Depression_Clinic$001'] });
      fireEvent.click(screen.getByTestId('bulk-select-all-subjects'));
      expect(onSelectedChange).toHaveBeenCalledWith(['Depression_Clinic$001', 'Depression_Clinic$002', 'c'.repeat(64)]);
    });

    it('should select only the subjects a search leaves shown, so a filter narrows a bulk selection', async () => {
      const { onSelectedChange } = renderSourceStep();
      search('002');
      await waitFor(() => expect(pickerRowLabels()).toEqual(['002']));
      fireEvent.click(screen.getByTestId('bulk-select-all-subjects'));
      expect(onSelectedChange).toHaveBeenCalledWith(['Depression_Clinic$002']);
    });

    it('should clear every shown subject from the header checkbox once all of them are selected', () => {
      const selectedIds = subjects.map(({ id }) => id);
      const { onSelectedChange } = renderSourceStep({ selectedIds });
      const selectAll = screen.getByTestId('bulk-select-all-subjects');
      expect(selectAll.getAttribute('aria-checked')).toBe('true');
      fireEvent.click(selectAll);
      expect(onSelectedChange).toHaveBeenCalledWith([]);
    });

    it('should leave the selection unchanged when a search shows no subjects, so select all is never vacuously ticked', async () => {
      const { onSelectedChange } = renderSourceStep({ selectedIds: ['Depression_Clinic$001'] });
      search('no such subject');
      await waitFor(() => expect(screen.queryAllByTestId('data-table-row')).toHaveLength(0));
      const selectAll = screen.getByTestId('bulk-select-all-subjects');
      expect(selectAll.getAttribute('aria-checked')).toBe('false');
      fireEvent.click(selectAll);
      expect(onSelectedChange).toHaveBeenCalledWith(['Depression_Clinic$001']);
    });

    it('should sort by a column ascending, then descending, as its header is clicked', () => {
      renderSourceStep();
      const header = sortHeader('Subject');
      fireEvent.click(header);
      expect(pickerRowLabels()).toEqual(['001', '002', 'ccccccccc']);
      fireEvent.click(header);
      expect(pickerRowLabels()).toEqual(['ccccccccc', '002', '001']);
    });

    it('should disable continuing until a subject is selected', () => {
      renderSourceStep();
      const continueButton = screen.getByTestId<HTMLButtonElement>('bulk-use-selected-subjects');
      expect(continueButton.disabled).toBe(true);
      expect(continueButton.textContent).toBe('Continue With Selected');
    });

    it('should continue with the selected subjects and show how many there are', () => {
      const { onSubjectsSelected } = renderSourceStep({
        selectedIds: ['Depression_Clinic$001', 'Depression_Clinic$002']
      });
      const continueButton = screen.getByTestId('bulk-use-selected-subjects');
      expect(continueButton.textContent).toBe('Continue With Selected (2)');
      fireEvent.click(continueButton);
      expect(onSubjectsSelected).toHaveBeenCalledWith(['Depression_Clinic$001', 'Depression_Clinic$002'], {});
    });

    it('should refuse a selection over the bulk limit and say why', () => {
      renderSourceStep({ selectedIds: Array.from({ length: 501 }, (_, index) => `subject-${index}`) });
      expect(screen.getByText('Selection is limited to 500 subjects')).toBeTruthy();
      expect(screen.getByTestId<HTMLButtonElement>('bulk-use-selected-subjects').disabled).toBe(true);
    });

    it('should show an email input for each subject when mail is enabled', () => {
      renderSourceStep({ isMailEnabled: true });
      expect(screen.getByTestId('bulk-email-Depression_Clinic$002')).toBeTruthy();
      expect(screen.getByTestId('bulk-email-Depression_Clinic$001')).toBeTruthy();
    });

    it('should call onEmailsChange when an email is typed', () => {
      const { onEmailsChange } = renderSourceStep({ isMailEnabled: true });
      fireEvent.change(screen.getByTestId('bulk-email-Depression_Clinic$002'), {
        target: { value: 'test@example.com' }
      });
      expect(onEmailsChange).toHaveBeenCalledWith({ Depression_Clinic$002: 'test@example.com' });
    });

    it('should pass emails along when continuing with selected subjects', () => {
      const { onSubjectsSelected } = renderSourceStep({
        emails: { Depression_Clinic$001: 'a@x.com' },
        isMailEnabled: true,
        selectedIds: ['Depression_Clinic$001']
      });
      fireEvent.click(screen.getByTestId('bulk-use-selected-subjects'));
      expect(onSubjectsSelected).toHaveBeenCalledWith(['Depression_Clinic$001'], { Depression_Clinic$001: 'a@x.com' });
    });

    it('should stop propagation when clicking the email input, so the row does not toggle', () => {
      const { onSelectedChange } = renderSourceStep({ isMailEnabled: true });
      fireEvent.click(screen.getByTestId('bulk-email-Depression_Clinic$002'));
      expect(onSelectedChange).not.toHaveBeenCalled();
    });

    it('should merge emails from the email list upload into the existing emails', async () => {
      const { onEmailsChange } = renderSourceStep({
        emails: { Depression_Clinic$002: 'existing@x.com' },
        isMailEnabled: true
      });
      fireEvent.click(screen.getByTestId('email-list-upload-toggle'));
      const file = new File(['subject_id,email\n001,new@x.com'], 'emails.csv', { type: 'text/csv' });
      const input = screen.getByTestId('email-list-upload').querySelector('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => expect(screen.getByTestId('email-list-apply')).toBeTruthy());
      fireEvent.click(screen.getByTestId('email-list-apply'));
      expect(onEmailsChange).toHaveBeenCalledWith({
        Depression_Clinic$001: 'new@x.com',
        Depression_Clinic$002: 'existing@x.com'
      });
    });
  });

  describe('back button', () => {
    it('should offer a way back in every source mode when the page supplies one', () => {
      const { onBack } = renderSourceStep();
      fireEvent.click(screen.getByText('Back'));
      switchTo('FILE');
      fireEvent.click(screen.getByText('Back'));
      switchTo('PASTE');
      fireEvent.click(screen.getByText('Back'));
      expect(onBack).toHaveBeenCalledTimes(3);
    });

    it('should render no footer for a file upload when there is nowhere to go back to', () => {
      renderSourceStep({ onBack: undefined });
      switchTo('FILE');
      expect(screen.queryByText('Back')).toBeNull();
      expect(screen.queryByRole('button', { name: /Continue/ })).toBeNull();
    });
  });

  describe('expected columns', () => {
    const formatHint = () => screen.getByTestId('bulk-source-format-hint').textContent;

    it.each(['FILE', 'PASTE'] as const)(
      'should state the expected columns in the %s tab, so neither source leaves the format unsaid',
      (mode) => {
        renderSourceStep();
        switchTo(mode);
        expect(formatHint()).toContain('Include a subject ID column');
      }
    );

    it.each(['FILE', 'PASTE'] as const)(
      'should offer an email column in the %s tab when mail is enabled, since the wizard can then send the links',
      (mode) => {
        renderSourceStep({ isMailEnabled: true });
        switchTo(mode);
        expect(formatHint()).toContain('An email column is optional.');
      }
    );

    it.each(['FILE', 'PASTE'] as const)(
      'should not offer an email column in the %s tab when mail is disabled, since the wizard would ignore it',
      (mode) => {
        renderSourceStep();
        switchTo(mode);
        expect(formatHint()).not.toContain('email');
      }
    );
  });

  describe('uploading a file', () => {
    it('should parse a delimited file as text', async () => {
      const { onParsed } = renderSourceStep();
      switchTo('FILE');
      dropFile(csvFile('subject_id\n001\n002'));
      await waitFor(() => expect(onParsed).toHaveBeenCalledOnce());
      expect(onParsed.mock.lastCall![0]).toMatchObject({
        headers: ['subject_id'],
        mode: 'ID',
        rows: [{ subject_id: '001' }, { subject_id: '002' }]
      });
      expect(parseWorkbook).not.toHaveBeenCalled();
    });

    it('should parse an Excel file as a workbook', async () => {
      vi.mocked(parseWorkbook).mockResolvedValue(workbookResult);
      const { onParsed } = renderSourceStep();
      switchTo('FILE');
      const file = workbookFile();
      dropFile(file);
      await waitFor(() => expect(onParsed).toHaveBeenCalledWith(workbookResult));
      expect(parseWorkbook).toHaveBeenCalledWith(file);
    });

    it('should refuse a file over the size limit before reading it, so an oversized upload never reaches the parser', async () => {
      const { onParsed } = renderSourceStep();
      switchTo('FILE');
      dropFile(oversizedFile('subjects.xlsx'));
      expect((await screen.findByTestId('bulk-error-list')).textContent).toContain(
        'File is larger than the 5 MB limit.'
      );
      expect(parseWorkbook).not.toHaveBeenCalled();
      expect(onParsed).not.toHaveBeenCalled();
    });

    it('should list the reasons a file could not be parsed instead of continuing', async () => {
      vi.mocked(parseWorkbook).mockRejectedValue(new BulkParseFailure([NO_SHEETS_ERROR]));
      const { onParsed } = renderSourceStep();
      switchTo('FILE');
      dropFile(workbookFile());
      expect((await screen.findByTestId('bulk-error-list')).textContent).toContain('The workbook contains no sheets.');
      expect(onParsed).not.toHaveBeenCalled();
    });

    it('should render the refusal below the input, so it sits with the action rather than above the file the user chose', async () => {
      vi.mocked(parseWorkbook).mockRejectedValue(new BulkParseFailure([NO_SHEETS_ERROR]));
      renderSourceStep();
      switchTo('FILE');
      dropFile(workbookFile());
      const errorList = await screen.findByTestId('bulk-error-list');
      const fileInput = screen.getByTestId('bulk-source-step').querySelector('input[type="file"]')!;
      expect(fileInput.compareDocumentPosition(errorList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('should clear parse errors when the user switches to another source', async () => {
      vi.mocked(parseWorkbook).mockRejectedValue(new BulkParseFailure([NO_SHEETS_ERROR]));
      renderSourceStep();
      switchTo('FILE');
      dropFile(workbookFile());
      await screen.findByTestId('bulk-error-list');
      switchTo('PASTE');
      expect(screen.queryByTestId('bulk-error-list')).toBeNull();
    });

    it('should rethrow an unexpected error rather than show it as a parse problem, so it is never swallowed', async () => {
      const unexpected = new Error('unexpected');
      vi.mocked(parseWorkbook).mockRejectedValue(unexpected);
      renderSourceStep();
      switchTo('FILE');
      await expect(captureUnhandledRejection(() => dropFile(workbookFile()))).resolves.toBe(unexpected);
      expect(screen.queryByTestId('bulk-error-list')).toBeNull();
    });
  });

  describe('pasting data', () => {
    it('should disable parsing until something other than whitespace is pasted', () => {
      renderSourceStep();
      switchTo('PASTE');
      const parseButton = screen.getByTestId<HTMLButtonElement>('bulk-parse-pasted');
      expect(parseButton.disabled).toBe(true);
      fireEvent.change(screen.getByTestId('bulk-paste-input'), { target: { value: '  \n ' } });
      expect(parseButton.disabled).toBe(true);
    });

    it('should parse the pasted text', async () => {
      const { onParsed } = renderSourceStep();
      switchTo('PASTE');
      fireEvent.change(screen.getByTestId('bulk-paste-input'), { target: { value: 'subject_id\n001' } });
      fireEvent.click(screen.getByTestId('bulk-parse-pasted'));
      await waitFor(() => expect(onParsed).toHaveBeenCalledOnce());
      expect(onParsed.mock.lastCall![0]).toMatchObject({ rows: [{ subject_id: '001' }] });
    });

    it('should list the reasons pasted text could not be parsed', async () => {
      const { onParsed } = renderSourceStep();
      switchTo('PASTE');
      fireEvent.change(screen.getByTestId('bulk-paste-input'), { target: { value: 'subject_id\n"001' } });
      fireEvent.click(screen.getByTestId('bulk-parse-pasted'));
      expect((await screen.findByTestId('bulk-error-list')).textContent).toContain('Quoted field unterminated');
      expect(onParsed).not.toHaveBeenCalled();
    });

    it('should show a refusal already on screen in the interface language chosen after it', async () => {
      renderSourceStep();
      switchTo('PASTE');
      fireEvent.change(screen.getByTestId('bulk-paste-input'), { target: { value: 'subject_id\n"001' } });
      fireEvent.click(screen.getByTestId('bulk-parse-pasted'));
      const errorList = await screen.findByTestId('bulk-error-list');
      act(() => i18n.changeLanguage('fr'));
      expect(errorList.textContent).toContain("Ligne 2 : Il manque le guillemet fermant d'un champ");
    });
  });
});
