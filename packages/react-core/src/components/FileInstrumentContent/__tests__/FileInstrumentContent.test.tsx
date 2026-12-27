import { i18n } from '@douglasneuroinformatics/libui/i18n';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { FileInstrumentContent } from '../FileInstrumentContent';

import type { FileInstrumentContentProps } from '../types';

function createFile(name: string, type = 'application/pdf') {
  return new File(['content'], name, { type });
}

function createProps(overrides: Partial<FileInstrumentContentProps> = {}): FileInstrumentContentProps {
  return {
    instrument: {
      content: {
        fileGroups: [{ basename: 'document', count: { max: 1, min: 1 }, label: 'Document', type: 'application/pdf' }]
      },
      id: 'instrument-id'
    } as any,
    onSubmit: vi.fn().mockResolvedValue(undefined),
    ...overrides
  };
}

function selectFile(dropzone: HTMLElement, file: File) {
  const input = dropzone.querySelector('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [file] } });
}

describe('FileInstrumentContent', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
    i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('should render one dropzone per file group', () => {
    render(<FileInstrumentContent {...createProps()} />);
    expect(screen.getAllByTestId('dropzone')).toHaveLength(1);
  });

  it('should show a validation error rather than submit when a required file is missing', async () => {
    const props = createProps();
    render(<FileInstrumentContent {...props} />);
    fireEvent.click(screen.getByText('Submit'));
    await waitFor(() => {
      expect(screen.getByTestId('error-box')).toBeTruthy();
    });
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it('should submit the selected file once it is uploaded', async () => {
    const props = createProps();
    render(<FileInstrumentContent {...props} />);

    await act(async () => {
      selectFile(screen.getByTestId('dropzone'), createFile('report.pdf'));
      await Promise.resolve();
    });
    fireEvent.click(screen.getByText('Submit'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    await waitFor(() => {
      expect(props.onSubmit).toHaveBeenCalledOnce();
    });
  });

  it('should show a generic error and re-enable submission when the upload fails', async () => {
    const props = createProps({ onSubmit: vi.fn().mockRejectedValue(new Error('network error')) });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<FileInstrumentContent {...props} />);

    await act(async () => {
      selectFile(screen.getByTestId('dropzone'), createFile('report.pdf'));
      await Promise.resolve();
    });
    expect(screen.getByTestId('dropzone').closest('[inert]')).toBeNull();
    fireEvent.click(screen.getByText('Submit'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    await waitFor(() => {
      expect(screen.getByText('Something Went Wrong')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Submit' }).hasAttribute('disabled')).toBe(false);
    expect(screen.getByTestId('dropzone').closest('[inert]')).toBeTruthy();
    expect(screen.getByText(/Submit again to retry with the same files/)).toBeTruthy();
    errorSpy.mockRestore();
  });

  it('should not let the files be changed once they are submitted, since the ones on screen would no longer be the ones saved', async () => {
    const props = createProps({ onSubmit: () => Promise.race<void>([]) });
    render(<FileInstrumentContent {...props} />);
    const dropzone = screen.getByTestId('dropzone');
    await act(async () => {
      selectFile(dropzone, createFile('report.pdf'));
      await Promise.resolve();
    });
    fireEvent.click(await screen.findByText('Submit'));

    expect(screen.getByRole('button', { name: 'Remove File' }).hasAttribute('disabled')).toBe(true);
    expect(dropzone.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      selectFile(dropzone, createFile('other.pdf'));
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByText('report.pdf')).toBeTruthy();
  });

  it('should accept a submission only once a dropped folder has been read, so an optional group is not saved without its files', async () => {
    let finishReading!: () => void;
    const slowDrive = new Promise<void>((resolve) => {
      finishReading = resolve;
    });
    const file = createFile('scan.pdf');
    // A directory reader is called until it returns an empty batch.
    const batches = [
      [{ file: (onRead: (file: File) => void) => onRead(file), fullPath: '/folder/scan.pdf', isFile: true }],
      []
    ];
    const folder = {
      createReader: () => ({
        readEntries: (onRead: (entries: object[]) => void) => void slowDrive.then(() => onRead(batches.shift()!))
      }),
      isDirectory: true
    };
    const props = createProps();
    props.instrument.content.fileGroups[0]!.count.min = 0;
    render(<FileInstrumentContent {...props} />);
    const submitButton = screen.getByRole('button', { name: 'Submit' });

    await act(async () => {
      fireEvent.drop(screen.getByTestId('dropzone'), {
        dataTransfer: { items: [{ kind: 'file', webkitGetAsEntry: () => folder }], types: ['Files'] }
      });
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByText('Reading Files…')).toBeTruthy();
    expect(submitButton.hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('dropzone'));
    fireEvent.drop(screen.getByTestId('dropzone'), { dataTransfer: { types: ['text/plain'] } });
    expect(submitButton.hasAttribute('disabled')).toBe(true);

    await act(async () => {
      finishReading();
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByText('scan.pdf')).toBeTruthy();
    expect(submitButton.hasAttribute('disabled')).toBe(false);
  });
});
