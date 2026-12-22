// Unlike the other fixtures, this one imports nothing from /runtime/v1, so its bundle can be evaluated
// in an empty vm context.

const locale = typeof window !== 'undefined' ? window.navigator.language : 'en-CA';

const unit = locale === 'en-US' ? 'lb' : 'kg';

const document = { title: 'Consent Form', version: 2 };

export default {
  clientDetails: {
    estimatedDuration: 1,
    instructions: ['Please complete the form']
  },
  content: {
    consent: {
      kind: 'boolean',
      label: `I have read version ${document.version} of the ${document.title}`,
      variant: 'radio'
    },
    weight: {
      kind: 'number',
      label: `Weight (${unit})`,
      variant: 'input'
    }
  },
  details: {
    description: 'This is a form instrument that reads the locale of the browser, where there is one',
    license: 'Apache-2.0',
    title: 'Form Instrument Stub (DOM Guard)'
  },
  internal: {
    edition: 1,
    name: 'FORM_INSTRUMENT_STUB_DOM_GUARD'
  },
  kind: 'FORM',
  language: 'en',
  measures: {},
  tags: ['<PLACEHOLDER>']
};
