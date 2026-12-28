import { i18n } from '@douglasneuroinformatics/libui/i18n';
import type { AnyUnilingualFormInstrument } from '@opendatacapture/runtime-core';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v3';

import { captureUnhandledRejection } from '../../../__tests__/capture-unhandled-rejection';
import { settleSubmittedForms } from '../../../__tests__/settle-submitted-forms';
import { FormContent } from '../FormContent';

import type { FormContentProps } from '../FormContent';

const instrument: AnyUnilingualFormInstrument = {
  __runtimeVersion: 1,
  clientDetails: { title: 'Stub Form (Client Title)' },
  content: { favoriteNumber: { kind: 'number', label: 'Favorite Number', variant: 'input' } },
  details: {
    description: 'A form under test',
    instructions: ['Please complete all questions'],
    license: 'Apache-2.0',
    title: 'Stub Form'
  },
  internal: { edition: 1, name: 'STUB_FORM' },
  kind: 'FORM',
  language: 'en',
  measures: null,
  tags: [],
  validationSchema: z.object({ favoriteNumber: z.number() })
};

const renderFormContent = (props: Partial<FormContentProps> = {}) => {
  const onSubmit = vi.fn();
  render(<FormContent instrument={instrument} onSubmit={onSubmit} {...props} />);
  return onSubmit;
};

const getInfoButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Instructions' });

describe('FormContent', () => {
  beforeAll(() => {
    i18n.init({ translations: {} });
    i18n.changeLanguage('en');
  });

  afterAll(settleSubmittedForms);

  afterEach(() => {
    cleanup();
    i18n.changeLanguage('en');
  });

  it('should title the form with the client-facing title when the instrument has one', () => {
    renderFormContent();
    expect(screen.getByRole('heading').textContent).toBe('Stub Form (Client Title)');
  });

  it('should fall back to the instrument title when the client details have none', () => {
    renderFormContent({ instrument: { ...instrument, clientDetails: { instructions: ['Answer honestly'] } } });
    expect(screen.getByRole('heading').textContent).toBe('Stub Form');
  });

  it('should show the instrument instructions in the info dialog', async () => {
    renderFormContent();
    fireEvent.click(getInfoButton());
    await waitFor(() => {
      expect(screen.getByText('Please complete all questions')).toBeTruthy();
    });
  });

  it('should prefer the client-facing instructions in the info dialog', async () => {
    renderFormContent({
      instrument: { ...instrument, clientDetails: { instructions: ['Answer honestly', 'Be brief'] } }
    });
    fireEvent.click(getInfoButton());
    await waitFor(() => {
      expect(screen.getByText('Answer honestly')).toBeTruthy();
    });
    expect(screen.getByText('Be brief')).toBeTruthy();
    expect(screen.queryByText('Please complete all questions')).toBeNull();
  });

  it('should focus the instructions when their dialog opens, so long ones can be scrolled from the keyboard', async () => {
    renderFormContent();
    fireEvent.click(getInfoButton());
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe('Please complete all questions');
    });
  });

  it('should disable the info button when there are no instructions to show', () => {
    renderFormContent({ instrument: { ...instrument, details: { ...instrument.details, instructions: [] } } });
    expect(getInfoButton().disabled).toBe(true);
  });

  it('should label the submit button in the active language when the host supplies a label', () => {
    i18n.changeLanguage('fr');
    renderFormContent({ submitButtonLabel: { en: 'Next', es: 'Siguiente', fr: 'Suivant' } });
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeTruthy();
  });

  it('should offer a reset button when the instrument declares one', () => {
    renderFormContent({ instrument: { ...instrument, resetButton: true } });
    expect(screen.getByRole('button', { name: 'Reset' })).toBeTruthy();
  });

  it('should offer no reset button to an instrument that does not declare one', () => {
    renderFormContent();
    expect(screen.queryByRole('button', { name: 'Reset' })).toBeNull();
  });

  describe('with a reset button', () => {
    const resettable: AnyUnilingualFormInstrument = {
      ...instrument,
      content: {
        favoriteNumber: { kind: 'number', label: 'Favorite Number', variant: 'input' },
        maritalStatus: {
          kind: 'string',
          label: 'Marital Status',
          options: { married: 'Married', single: 'Single' },
          variant: 'select'
        }
      },
      resetButton: true,
      validationSchema: z.object({ favoriteNumber: z.number(), maritalStatus: z.enum(['married', 'single']) })
    };

    const getMaritalStatus = () => document.querySelector<HTMLSelectElement>('select[name="maritalStatus"]')!;

    const answer = (favoriteNumber: string, maritalStatus: string) => {
      fireEvent.change(screen.getByLabelText('Favorite Number'), { target: { value: favoriteNumber } });
      fireEvent.change(getMaritalStatus(), { target: { value: maritalStatus } });
    };

    it('should clear every answer, not only the validation errors, when the reset button is clicked', async () => {
      const onSubmit = renderFormContent({ instrument: resettable });
      answer('7', 'married');
      await waitFor(() => {
        expect(getMaritalStatus().value).toBe('married');
      });
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      await waitFor(() => {
        expect(screen.getByLabelText<HTMLInputElement>('Favorite Number').value).toBe('');
      });
      // An unanswered select holds its first option in the element read above, so only a submission tells.
      fireEvent.change(screen.getByLabelText('Favorite Number'), { target: { value: '3' } });
      fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
      await waitFor(() => expect(screen.getAllByTestId('error-message-text')).toHaveLength(1));
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('should submit the answers given after a reset', async () => {
      const onSubmit = renderFormContent({ instrument: resettable });
      answer('7', 'married');
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      answer('3', 'single');
      fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledWith({ data: { favoriteNumber: 3, maritalStatus: 'single' }, kind: 'FORM' });
      });
    });

    it('should keep every answer when the save fails, so the subject can retry without entering them again', async () => {
      const error = new Error('Network Error');
      renderFormContent({ instrument: resettable, onSubmit: () => Promise.reject(error) });
      answer('7', 'married');
      const rejection = await act(() => {
        return captureUnhandledRejection(() => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
      });
      expect(rejection).toBe(error);
      await act(settleSubmittedForms);
      expect(screen.getByLabelText<HTMLInputElement>('Favorite Number').value).toBe('7');
      expect(getMaritalStatus().value).toBe('married');
    });
  });

  it('should submit the validated answers tagged as form data', async () => {
    const onSubmit = renderFormContent();
    fireEvent.change(screen.getByLabelText('Favorite Number'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ data: { favoriteNumber: 7 }, kind: 'FORM' });
    });
  });

  it('should disable the submit button until the save settles, so a correction cannot be submitted and ignored', async () => {
    const { promise, reject } = Promise.withResolvers<void>();
    renderFormContent({ onSubmit: () => promise });
    const submitButton = screen.getByRole<HTMLButtonElement>('button', { name: 'Submit' });
    fireEvent.change(screen.getByLabelText('Favorite Number'), { target: { value: '7' } });
    fireEvent.click(submitButton);
    await waitFor(() => expect(submitButton.disabled).toBe(true));
    await act(() => captureUnhandledRejection(() => reject(new Error('Network Error'))));
    expect(submitButton.disabled).toBe(false);
  });

  it('should not summarize errors before the form has been submitted', () => {
    renderFormContent();
    expect(screen.queryByTestId('form-error-summary')).toBeNull();
  });

  it('should summarize errors under the submit button when submission fails validation', async () => {
    const onSubmit = renderFormContent();
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(screen.getByTestId('form-error-summary').textContent).toMatch(/Resolve the errors above/);
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('should clear the error summary once the corrected answers submit', async () => {
    const onSubmit = renderFormContent();
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await screen.findByTestId('form-error-summary');
    fireEvent.change(screen.getByLabelText('Favorite Number'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalled();
    });
    expect(screen.queryByTestId('form-error-summary')).toBeNull();
  });

  it('should focus and scroll to the first invalid field, so the user lands on what needs fixing', async () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    renderFormContent({
      instrument: {
        ...instrument,
        content: {
          favoriteNumber: { kind: 'number', label: 'Favorite Number', variant: 'input' },
          nickname: { kind: 'string', label: 'Nickname', variant: 'input' }
        },
        validationSchema: z.object({ favoriteNumber: z.number(), nickname: z.string() })
      }
    });
    fireEvent.change(screen.getByLabelText('Favorite Number'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Nickname'));
    });
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    scrollIntoView.mockRestore();
  });

  it('should leave scrolling alone when the only error belongs to the whole form rather than a field', async () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    renderFormContent({
      instrument: {
        ...instrument,
        validationSchema: z
          .object({ favoriteNumber: z.number() })
          .refine(() => false, { message: 'Form-level problem' })
      }
    });
    fireEvent.change(screen.getByLabelText('Favorite Number'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await screen.findByTestId('form-error-summary');
    expect(scrollIntoView).not.toHaveBeenCalled();
    scrollIntoView.mockRestore();
  });
});
