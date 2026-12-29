import type { Language } from '@opendatacapture/schemas/core';
import type {
  LoginTheme,
  LogoAlignment,
  LogoSize,
  LogoSource,
  PanelSection,
  PanelVerticalAlignment
} from '@opendatacapture/schemas/setup';

import type { RightPanelOption } from './constants';

/** Text as the editor's inputs hold it: a string for every interface language, blank where none is written. */
export type FormText = { [L in Language]: string };

export type BrandingTextField = 'instanceDetails' | 'instanceName' | 'instanceTagline';

export type FormState = {
  boldDetails: boolean;
  boldName: boolean;
  boldResourceLinks: boolean;
  boldTagline: boolean;
  customLogoHeight: string;
  /** Uploaded logo image as a data URI (the 'upload' slot) */
  customLogoSrc: string;
  /** External logo image URL (the 'url' slot) */
  customLogoUrl: string;
  customLogoWidth: string;
  customPrimaryColor: string;
  customSecondaryColor: string;
  /** Per-section font size (px), or null to use the default size */
  detailsFontSize: null | number;
  enableBranding: boolean;
  instanceDetails: FormText;
  instanceName: FormText;
  instanceTagline: FormText;
  loginTheme: LoginTheme;
  logoAlignment: LogoAlignment;
  logoSize: LogoSize;
  /** Which logo slot is active: 'upload' or 'url' */
  logoSource: LogoSource;
  nameAlignment: LogoAlignment;
  nameFontSize: null | number;
  /** Hex color applied to all left-panel text (always set; seeded with the default). */
  panelTextColor: string;
  /** Where the left panel's content stack sits vertically */
  panelVerticalAlignment: PanelVerticalAlignment;
  resourceLinks: { href: string; label: FormText }[];
  resourceLinksFontSize: null | number;
  /** 'none' means no right-panel override; otherwise one of LoginTheme */
  rightPanelOption: RightPanelOption;
  rightPanelPrimaryColor: string;
  rightPanelSecondaryColor: string;
  sectionsOrder: PanelSection[];
  showDetails: boolean;
  showFooterLinks: boolean;
  showLogo: boolean;
  showResourceLinks: boolean;
  showTagline: boolean;
  taglineFontSize: null | number;
};
