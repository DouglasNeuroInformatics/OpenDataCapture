import { describe, expect, it } from 'vitest';

import {
  $BrandingConfig,
  $InitAppOptions,
  $SetupState,
  $UpdateSetupStateData,
  PANEL_VERTICAL_ALIGNMENTS
} from '../setup.js';

describe('$BrandingConfig', () => {
  describe('customLogoSrc', () => {
    it.each([
      ['data:image/png;base64,iVBORw0KGgo='],
      ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
      ['data:image/svg+xml;base64,PHN2Zy8+'],
      ['data:image/webp;base64,UklGRg=='],
      // Uploaded by an earlier version, before the editor narrowed the accepted types
      ['data:image/gif;base64,R0lGODlh']
    ])('should accept the image data URI %s', (customLogoSrc) => {
      expect($BrandingConfig.safeParse({ customLogoSrc }).success).toBe(true);
    });

    it('should accept an http(s) URL, as saved before customLogoUrl existed', () => {
      expect($BrandingConfig.safeParse({ customLogoSrc: 'https://example.org/logo.png' }).success).toBe(true);
    });

    it.each([
      ['javascript:alert(1)'],
      ['data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='],
      ['data:application/javascript;base64,YWxlcnQoMSk='],
      ['vbscript:msgbox(1)'],
      ['not-a-url-at-all']
    ])('should reject the non-image value %s', (customLogoSrc) => {
      expect($BrandingConfig.safeParse({ customLogoSrc }).success).toBe(false);
    });
  });

  describe('customLogoUrl', () => {
    it('should accept an http(s) URL', () => {
      expect($BrandingConfig.safeParse({ customLogoUrl: 'https://example.org/logo.png' }).success).toBe(true);
    });

    it.each([['javascript:alert(1)'], ['data:text/html;base64,PHNjcmlwdD4=']])(
      'should reject the non-http(s) URL %s',
      (customLogoUrl) => {
        expect($BrandingConfig.safeParse({ customLogoUrl }).success).toBe(false);
      }
    );
  });
});

describe('$UpdateSetupStateData', () => {
  it('should reject unknown time zones', () => {
    expect($UpdateSetupStateData.safeParse({ displayTimeZone: 'server' }).success).toBe(false);
  });

  it('should leave the time zone unchanged when saving another setting', () => {
    expect($UpdateSetupStateData.parse({ tableColorMode: 'tags' })).not.toHaveProperty('displayTimeZone');
  });

  describe('tableColorMode', () => {
    it.each(['tags', 'text', 'none'])('should accept the mode %s', (value) => {
      expect($UpdateSetupStateData.safeParse({ tableColorMode: value }).success).toBe(true);
    });

    it('should reject an undeclared mode', () => {
      expect($UpdateSetupStateData.safeParse({ tableColorMode: 'rainbow' }).success).toBe(false);
    });
  });

  describe('seriesCompletionAnimation', () => {
    it.each(['confetti', 'fireworks', 'balloons', 'ripple', 'stars', 'none'])(
      'should accept the animation %s',
      (value) => {
        expect($UpdateSetupStateData.safeParse({ seriesCompletionAnimation: value }).success).toBe(true);
      }
    );

    it('should reject an undeclared animation', () => {
      expect($UpdateSetupStateData.safeParse({ seriesCompletionAnimation: 'sparkles' }).success).toBe(false);
    });
  });

  describe('defaultAssignmentDurationDays', () => {
    it.each([1, 30, 365, 3650])('should accept the positive whole day count %d', (value) => {
      expect($UpdateSetupStateData.safeParse({ defaultAssignmentDurationDays: value }).success).toBe(true);
    });

    it.each([0, -1, 1.5, 3651])('should reject the out-of-range or non-integer value %d', (value) => {
      expect($UpdateSetupStateData.safeParse({ defaultAssignmentDurationDays: value }).success).toBe(false);
    });

    it('should allow the field to be omitted', () => {
      expect($UpdateSetupStateData.safeParse({}).success).toBe(true);
    });
  });

  describe('activeLanguages', () => {
    it('should accept a subset of the interface languages', () => {
      expect($UpdateSetupStateData.safeParse({ activeLanguages: ['en', 'es'] }).success).toBe(true);
    });

    it('should reject an unknown language code, which would empty the language toggle for everyone', () => {
      expect($UpdateSetupStateData.safeParse({ activeLanguages: ['klingon'] }).success).toBe(false);
    });

    it('should reject an empty set, leaving no way to restore a language through the UI', () => {
      expect($UpdateSetupStateData.safeParse({ activeLanguages: [] }).success).toBe(false);
    });

    it('should allow the field to be omitted', () => {
      expect($UpdateSetupStateData.safeParse({}).success).toBe(true);
    });
  });
});

describe('$BrandingConfig', () => {
  describe('resourceLinksFontSize', () => {
    it('should accept a supported font size', () => {
      expect($BrandingConfig.safeParse({ resourceLinksFontSize: 16 }).success).toBe(true);
    });
    it('should reject a font size not in the supported list', () => {
      expect($BrandingConfig.safeParse({ resourceLinksFontSize: 13 }).success).toBe(false);
    });
  });

  describe('panelVerticalAlignment', () => {
    it.each(PANEL_VERTICAL_ALIGNMENTS)('should accept the alignment %s', (panelVerticalAlignment) => {
      expect($BrandingConfig.safeParse({ panelVerticalAlignment }).success).toBe(true);
    });

    it('should reject an alignment the panel cannot draw', () => {
      expect($BrandingConfig.safeParse({ panelVerticalAlignment: 'middle' }).success).toBe(false);
    });
  });

  describe('sectionsOrder', () => {
    it('should accept a permutation of the panel sections with no duplicates', () => {
      expect($BrandingConfig.safeParse({ sectionsOrder: ['logo', 'name', 'tagline'] }).success).toBe(true);
    });
    it('should reject a sectionsOrder containing a duplicate section', () => {
      expect($BrandingConfig.safeParse({ sectionsOrder: ['logo', 'logo'] }).success).toBe(false);
    });
  });
});

describe('$InitAppOptions', () => {
  it('should reject a request without a setup token, since an instance is never set up without one', () => {
    const result = $InitAppOptions.safeParse({
      admin: { firstName: 'Ada', lastName: 'Admin', password: 'password', username: 'admin' },
      enableExperimentalFeatures: false,
      initDemo: false
    });
    expect(result.error?.issues.map(({ path }) => path)).toStrictEqual([['setupToken']]);
  });

  it('should drop a permission set sent for the first administrator, who holds every permission already', () => {
    const result = $InitAppOptions.safeParse({
      admin: { firstName: 'Ada', lastName: 'Admin', password: 'password', permissionSetId: 'set-1', username: 'admin' },
      enableExperimentalFeatures: false,
      initDemo: false,
      setupToken: 'token'
    });
    expect(result.data?.admin).not.toHaveProperty('permissionSetId');
  });
});

describe('$SetupState', () => {
  const state = {
    activeLanguages: ['en'],
    isDemo: false,
    isGatewayEnabled: false,
    isSetup: true,
    release: { buildTime: 0, type: 'production', version: '1.0.0' },
    uptime: 0
  };

  it('should use UTC when the server omits the time zone', () => {
    expect($SetupState.parse(state).displayTimeZone).toBe('UTC');
  });

  it('should read the default animation for a server that predates the setting, so no client resolves undefined', () => {
    expect($SetupState.parse(state).seriesCompletionAnimation).toBe('confetti');
  });

  it('should reject an undeclared animation', () => {
    expect($SetupState.safeParse({ ...state, seriesCompletionAnimation: 'sparkles' }).success).toBe(false);
  });
});
