import React, { useEffect, useMemo, useRef, useState } from 'react';

import { useNotificationsStore, useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { ActiveLanguages, Language } from '@opendatacapture/schemas/core';
import { $BrandingConfig, PANEL_SECTIONS } from '@opendatacapture/schemas/setup';
import type { BrandingConfig, BrandingText } from '@opendatacapture/schemas/setup';
import { useBlocker } from '@tanstack/react-router';

import { useSetupStateQuery } from '@/hooks/useSetupStateQuery';
import { useUpdateSetupStateMutation } from '@/hooks/useUpdateSetupStateMutation';
import { LOGIN_THEME_COLORS } from '@/utils/branding';
import { authoredLanguages, omitBlankLanguages, omitBlankOptionalText } from '@/utils/language';

import {
  ACCEPTED_LOGO_MIME_TYPES,
  DEFAULT_PANEL_TEXT_COLOR,
  DEFAULT_SECTIONS_ORDER,
  HEX_PATTERN,
  MAX_LOGO_BYTES,
  RIGHT_PANEL_OPTIONS,
  URL_PATTERN
} from './constants';
import { readLogoAsWebpDataUrl } from './image';

import type { RightPanelOption } from './constants';
import type { BrandingTextField, FormState, FormText } from './types';

const toFormText = (saved?: BrandingText | null): FormText => ({
  en: saved?.en ?? '',
  es: saved?.es ?? '',
  fr: saved?.fr ?? ''
});

const trimText = (text: FormText): FormText => ({ en: text.en.trim(), es: text.es.trim(), fr: text.fr.trim() });

const buildFormState = (saved: BrandingConfig | null | undefined): FormState => {
  const savedLogoSrc = saved?.customLogoSrc ?? '';
  const savedLogoUrl = saved?.customLogoUrl ?? '';
  const legacyUrlInSrc = !savedLogoUrl && savedLogoSrc !== '' && !savedLogoSrc.startsWith('data:');
  return {
    boldDetails: saved?.boldDetails === true,
    boldName: saved?.boldName !== false,
    boldResourceLinks: saved?.boldResourceLinks === true,
    boldTagline: saved?.boldTagline === true,
    customLogoHeight: saved?.customLogoHeight ? String(saved.customLogoHeight) : '',
    customLogoSrc: legacyUrlInSrc ? '' : savedLogoSrc,
    customLogoUrl: legacyUrlInSrc ? savedLogoSrc : savedLogoUrl,
    customLogoWidth: saved?.customLogoWidth ? String(saved.customLogoWidth) : '',
    customPrimaryColor: saved?.customPrimaryColor ?? LOGIN_THEME_COLORS.ocean.primary,
    customSecondaryColor: saved?.customSecondaryColor ?? LOGIN_THEME_COLORS.ocean.secondary,
    detailsFontSize: saved?.detailsFontSize ?? null,
    enableBranding: saved?.enableBranding === true,
    instanceDetails: toFormText(saved?.instanceDetails),
    instanceName: toFormText(saved?.instanceName),
    instanceTagline: toFormText(saved?.instanceTagline),
    loginTheme: saved?.loginTheme ?? 'slate',
    logoAlignment: saved?.logoAlignment ?? 'left',
    logoSize: saved?.logoSize ?? 'small',
    logoSource: saved?.logoSource ?? (legacyUrlInSrc ? 'url' : 'upload'),
    nameAlignment: saved?.nameAlignment ?? 'left',
    nameFontSize: saved?.nameFontSize ?? null,
    panelTextColor: saved?.panelTextColor ?? DEFAULT_PANEL_TEXT_COLOR,
    panelVerticalAlignment: saved?.panelVerticalAlignment ?? 'top',
    resourceLinks: saved?.resourceLinks?.length
      ? saved.resourceLinks.map((l) => ({ href: l.href, label: toFormText(l.label) }))
      : [],
    resourceLinksFontSize: saved?.resourceLinksFontSize ?? null,
    rightPanelOption: RIGHT_PANEL_OPTIONS.includes((saved?.rightPanelTheme ?? 'none') as RightPanelOption)
      ? ((saved?.rightPanelTheme ?? 'none') as RightPanelOption)
      : 'none',
    rightPanelPrimaryColor: saved?.rightPanelPrimaryColor ?? LOGIN_THEME_COLORS.slate.primary,
    rightPanelSecondaryColor: saved?.rightPanelSecondaryColor ?? LOGIN_THEME_COLORS.slate.secondary,
    sectionsOrder:
      saved?.sectionsOrder?.length === PANEL_SECTIONS.length ? saved.sectionsOrder : DEFAULT_SECTIONS_ORDER,
    showDetails: saved?.showDetails !== false,
    showFooterLinks: saved?.showFooterLinks ?? true,
    showLogo: saved?.showLogo !== false,
    showResourceLinks: saved?.showResourceLinks ?? false,
    showTagline: saved?.showTagline !== false,
    taglineFontSize: saved?.taglineFontSize ?? null
  };
};

/**
 * The languages to offer text inputs in. The login page falls back on text in a language the instance no
 * longer offers, so such text keeps its inputs.
 */
const listTextLanguages = (
  activeLanguages: ActiveLanguages,
  saved: BrandingConfig | null | undefined
): readonly Language[] => {
  const savedTexts = [
    saved?.instanceDetails,
    saved?.instanceName,
    saved?.instanceTagline,
    ...(saved?.resourceLinks ?? []).map((l) => l.label)
  ];
  return [...new Set([...activeLanguages, ...savedTexts.flatMap((text) => authoredLanguages(text))])];
};

/** The form at one moment, for the unsaved-changes check. */
type FormSnapshot = { customLogoSrc: string; otherFields: string };

/**
 * The uploaded logo is a data URI that can be megabytes, so it is left out of the fields serialized on
 * every keystroke. Comparing it whole stays cheap, since typing elsewhere leaves it the same string.
 */
const snapshotForm = ({ customLogoSrc, ...otherFields }: FormState): FormSnapshot => ({
  customLogoSrc,
  otherFields: JSON.stringify(otherFields)
});

const isSameSnapshot = (a: FormSnapshot, b: FormSnapshot) => {
  return a.otherFields === b.otherFields && a.customLogoSrc === b.customLogoSrc;
};

/**
 * The text-colour picker has no enable toggle: it is always shown, seeded with the colour the
 * panel's own `text-primary-foreground` resolves to. Storing that seed would be an override like
 * any other — `LoginBrandingPanel`'s `tc` drops every theme class the moment `panelTextColor` is
 * set — so an admin who never touched the picker would pin the panel to one literal colour. The
 * untouched seed is therefore stored as no override at all, which renders identically today and
 * keeps following the token if an instance ever redefines it.
 */
const toStoredPanelTextColor = (value: string): null | string => {
  return !HEX_PATTERN.test(value) || value.toLowerCase() === DEFAULT_PANEL_TEXT_COLOR ? null : value;
};

const parseDimension = (v: string): null | number => {
  const n = Number.parseInt(v.trim(), 10);
  return !v.trim() || Number.isNaN(n) || n <= 0 || n > 5000 ? null : n;
};

/**
 * Owns all login-page branding editor state: the live `form`, every mutation
 * helper, the derived validation flags, the live-preview branding object, the
 * submit handler, and the unsaved-changes blocker. Returns a single object so it
 * can be threaded to the editor's child components without prop-drilling each field.
 */
export const useBrandingForm = () => {
  const { t } = useTranslation();
  const addNotification = useNotificationsStore((store) => store.addNotification);
  const setupStateQuery = useSetupStateQuery();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateSetupStateMutation = useUpdateSetupStateMutation({
    successNotification: {
      message: t({
        en: 'The login page has been updated.',
        es: 'La página de inicio de sesión se ha actualizado.',
        fr: 'La page de connexion a été mise à jour.'
      }),
      title: t({ en: 'Success', es: 'Operación realizada', fr: 'Succès' })
    }
  });

  const { activeLanguages, branding: saved } = setupStateQuery.data;

  const [form, setForm] = useState<FormState>(() => buildFormState(saved));
  const [textLanguages, setTextLanguages] = useState(() => listTextLanguages(activeLanguages, saved));

  // ── Unsaved-changes guard ───────────────────────────────────────────────
  // Snapshot of the form state as it appeared when last saved (or on mount).
  // Used to detect unsaved edits and warn the user before they navigate away.
  // Memoized so the form is serialized only when it changes.
  const formSnapshot = useMemo(() => snapshotForm(form), [form]);
  const savedSnapshotRef = useRef<FormSnapshot>(formSnapshot);
  const isDirty = !isSameSnapshot(formSnapshot, savedSnapshotRef.current);

  // Rehydrate the form when the server data changes (e.g. after a save triggers
  // a refetch) — but only when there are no unsaved local edits. While there are,
  // no language loses its inputs, since the edits may include text in it.
  useEffect(() => {
    const refreshedLanguages = listTextLanguages(activeLanguages, saved);
    if (isDirty) {
      setTextLanguages((prev) => [...new Set([...prev, ...refreshedLanguages])]);
    } else {
      const fresh = buildFormState(saved);
      setForm(fresh);
      savedSnapshotRef.current = snapshotForm(fresh);
      setTextLanguages(refreshedLanguages);
    }
  }, [activeLanguages, saved]);

  // Block in-app navigation (TanStack Router back button, link clicks, etc.)
  // and the native `beforeunload` (tab close / refresh / external nav) when dirty.
  // `withResolver` gives us proceed/reset controls to drive a custom dialog
  // instead of the native confirm() — lets us show Yes/No with No as default.
  const blocker = useBlocker({
    enableBeforeUnload: () => isDirty,
    shouldBlockFn: () => isDirty,
    withResolver: true
  });

  // ── State helpers ────────────────────────────────────────────────────────

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateText = (field: BrandingTextField, lang: Language, value: string) => {
    setForm((prev) => ({ ...prev, [field]: { ...prev[field], [lang]: value } }));
  };

  const updateResourceLinkHref = (index: number, value: string) => {
    setForm((prev) => ({
      ...prev,
      resourceLinks: prev.resourceLinks.map((l, i) => (i === index ? { ...l, href: value } : l))
    }));
  };

  const updateResourceLinkLabel = (index: number, lang: Language, value: string) => {
    setForm((prev) => ({
      ...prev,
      resourceLinks: prev.resourceLinks.map((l, i) => {
        return i === index ? { ...l, label: { ...l.label, [lang]: value } } : l;
      })
    }));
  };

  const addResourceLink = () => {
    setForm((prev) => ({
      ...prev,
      resourceLinks: [...prev.resourceLinks, { href: '', label: toFormText() }]
    }));
  };

  const removeResourceLink = (index: number) => {
    setForm((prev) => ({ ...prev, resourceLinks: prev.resourceLinks.filter((_, i) => i !== index) }));
  };

  const moveSection = (fromIndex: number, toIndex: number) => {
    setForm((prev) => {
      const order = [...prev.sectionsOrder];
      const [item] = order.splice(fromIndex, 1);
      order.splice(toIndex, 0, item!);
      return { ...prev, sectionsOrder: order };
    });
  };

  const handleLogoFile = (file: File | undefined) => {
    if (!file) {
      return;
    } else if (!(ACCEPTED_LOGO_MIME_TYPES as readonly string[]).includes(file.type)) {
      addNotification({
        message: t({
          en: 'The selected file must be an SVG, PNG, JPEG, or WebP image.',
          es: 'El archivo seleccionado debe ser una imagen SVG, PNG, JPEG o WebP.',
          fr: 'Le fichier sélectionné doit être une image SVG, PNG, JPEG ou WebP.'
        }),
        title: t({
          en: 'Unsupported File Type',
          es: 'Tipo de archivo no admitido',
          fr: 'Type de fichier non pris en charge'
        }),
        type: 'error'
      });
      return;
    } else if (file.size > MAX_LOGO_BYTES) {
      // Checked against the file as picked; the stored copy is usually far
      // smaller, since a raster upload is re-encoded to WebP below.
      addNotification({
        message: t({
          en: 'The selected image is larger than 2 MB.',
          es: 'La imagen seleccionada supera los 2 MB.',
          fr: "L'image sélectionnée dépasse 2 Mo."
        }),
        title: t({ en: 'File Too Large', es: 'Archivo demasiado grande', fr: 'Fichier trop volumineux' }),
        type: 'error'
      });
      return;
    }
    readLogoAsWebpDataUrl(file)
      .then((dataUrl) => update('customLogoSrc', dataUrl))
      .catch((error: unknown) => {
        console.error(error);
        addNotification({
          message: t({
            en: 'The selected file could not be read as an image.',
            es: 'No se pudo leer el archivo seleccionado como imagen.',
            fr: "Le fichier sélectionné n'a pas pu être lu comme une image."
          }),
          title: t({ en: 'Invalid Image', es: 'Imagen no válida', fr: 'Image invalide' }),
          type: 'error'
        });
      });
  };

  // ── Derived ──────────────────────────────────────────────────────────────

  const customWidth = parseDimension(form.customLogoWidth);
  const customHeight = parseDimension(form.customLogoHeight);

  const isCustomSizeInvalid =
    form.showLogo &&
    form.logoSize === 'custom' &&
    ((form.customLogoWidth.trim() !== '' && customWidth === null) ||
      (form.customLogoHeight.trim() !== '' && customHeight === null) ||
      (customWidth === null && customHeight === null));

  // Checked whichever logo source is in use, and while the logo is hidden, since it is saved either way.
  const customLogoUrl = form.customLogoUrl.trim() || null;
  const isLogoUrlInvalid = !$BrandingConfig.shape.customLogoUrl.safeParse(customLogoUrl).success;

  const isCustomColorInvalid =
    form.loginTheme === 'custom' &&
    (!HEX_PATTERN.test(form.customPrimaryColor) || !HEX_PATTERN.test(form.customSecondaryColor));

  const isRightPanelCustomColorInvalid =
    form.rightPanelOption === 'custom' &&
    (!HEX_PATTERN.test(form.rightPanelPrimaryColor) || !HEX_PATTERN.test(form.rightPanelSecondaryColor));

  // The left-panel text color is always shown (no enable toggle), so it just
  // needs to be a valid hex; an empty/garbage value disables Save.
  const isPanelTextColorInvalid = !HEX_PATTERN.test(form.panelTextColor);

  const isResourceLinkHrefInvalid = (href: string): boolean => {
    const trimmed = href.trim();
    return !trimmed || !URL_PATTERN.test(trimmed);
  };
  const hasInvalidResourceLinks =
    form.showResourceLinks &&
    form.resourceLinks.some((l) => authoredLanguages(l.label).length === 0 || isResourceLinkHrefInvalid(l.href));

  const isFormInvalid =
    isCustomColorInvalid ||
    isRightPanelCustomColorInvalid ||
    isPanelTextColorInvalid ||
    isCustomSizeInvalid ||
    isLogoUrlInvalid ||
    hasInvalidResourceLinks;

  const isSubmitDisabled = isFormInvalid || updateSetupStateMutation.isPending;

  // Live-preview branding object. Mirrors the shape persisted by handleSubmit so
  // the on-screen preview reflects exactly what saving would produce. Unlike the
  // submit payload, it keeps the raw form values (e.g. an in-progress logo URL)
  // so the preview updates as the admin types; the `null` coalescing only guards
  // values the panel can't render (empty logo, non-custom theme colors).
  const previewBranding: BrandingConfig = {
    boldDetails: form.boldDetails,
    boldName: form.boldName,
    boldResourceLinks: form.boldResourceLinks,
    boldTagline: form.boldTagline,
    customLogoHeight: customHeight,
    customLogoSrc: form.customLogoSrc || null,
    customLogoUrl: form.customLogoUrl || null,
    customLogoWidth: customWidth,
    customPrimaryColor: form.customPrimaryColor,
    customSecondaryColor: form.customSecondaryColor,
    detailsFontSize: form.detailsFontSize,
    enableBranding: form.enableBranding,
    instanceDetails: form.instanceDetails,
    instanceName: form.instanceName,
    instanceTagline: form.instanceTagline,
    loginTheme: form.loginTheme,
    logoAlignment: form.logoAlignment,
    logoSize: form.logoSize,
    logoSource: form.logoSource,
    nameAlignment: form.nameAlignment,
    nameFontSize: form.nameFontSize,
    panelTextColor: toStoredPanelTextColor(form.panelTextColor),
    panelVerticalAlignment: form.panelVerticalAlignment,
    resourceLinks: form.resourceLinks,
    resourceLinksFontSize: form.resourceLinksFontSize,
    rightPanelPrimaryColor: form.rightPanelOption === 'custom' ? form.rightPanelPrimaryColor : null,
    rightPanelSecondaryColor: form.rightPanelOption === 'custom' ? form.rightPanelSecondaryColor : null,
    rightPanelTheme: form.rightPanelOption === 'none' ? null : form.rightPanelOption,
    sectionsOrder: form.sectionsOrder,
    showDetails: form.showDetails,
    showFooterLinks: form.showFooterLinks,
    showLogo: form.showLogo,
    showResourceLinks: form.showResourceLinks,
    showTagline: form.showTagline,
    taglineFontSize: form.taglineFontSize
  };

  // ── Submit ───────────────────────────────────────────────────────────────

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    // Guard again on submit in case Enter bypassed the disabled Save button.
    if (isFormInvalid) {
      return;
    }
    const resourceLinks = form.showResourceLinks
      ? form.resourceLinks.map((l) => ({ href: l.href.trim(), label: omitBlankLanguages(trimText(l.label)) }))
      : [];
    // Capture the snapshot at submit time so a concurrent edit during the
    // request doesn't get marked clean if the user typed while saving.
    const submittedSnapshot = snapshotForm(form);
    updateSetupStateMutation.mutate(
      {
        branding: {
          boldDetails: form.boldDetails,
          boldName: form.boldName,
          boldResourceLinks: form.boldResourceLinks,
          boldTagline: form.boldTagline,
          customLogoHeight: form.logoSize === 'custom' ? customHeight : null,
          customLogoSrc: form.customLogoSrc.trim() || null,
          customLogoUrl,
          customLogoWidth: form.logoSize === 'custom' ? customWidth : null,
          customPrimaryColor: form.loginTheme === 'custom' ? form.customPrimaryColor : null,
          customSecondaryColor: form.loginTheme === 'custom' ? form.customSecondaryColor : null,
          detailsFontSize: form.detailsFontSize,
          enableBranding: form.enableBranding,
          instanceDetails: omitBlankOptionalText(trimText(form.instanceDetails)),
          instanceName: omitBlankOptionalText(trimText(form.instanceName)),
          instanceTagline: omitBlankOptionalText(trimText(form.instanceTagline)),
          loginTheme: form.loginTheme,
          logoAlignment: form.logoAlignment,
          logoSize: form.logoSize,
          logoSource: form.logoSource,
          nameAlignment: form.nameAlignment,
          nameFontSize: form.nameFontSize,
          panelTextColor: toStoredPanelTextColor(form.panelTextColor),
          panelVerticalAlignment: form.panelVerticalAlignment,
          resourceLinks,
          resourceLinksFontSize: form.resourceLinksFontSize,
          rightPanelPrimaryColor: form.rightPanelOption === 'custom' ? form.rightPanelPrimaryColor : null,
          rightPanelSecondaryColor: form.rightPanelOption === 'custom' ? form.rightPanelSecondaryColor : null,
          rightPanelTheme: form.rightPanelOption === 'none' ? null : form.rightPanelOption,
          sectionsOrder: form.sectionsOrder,
          showDetails: form.showDetails,
          showFooterLinks: form.showFooterLinks,
          showLogo: form.showLogo,
          showResourceLinks: resourceLinks.length > 0,
          showTagline: form.showTagline,
          taglineFontSize: form.taglineFontSize
        }
      },
      {
        onSuccess: () => {
          savedSnapshotRef.current = submittedSnapshot;
        }
      }
    );
  };

  return {
    activeLanguages,
    addResourceLink,
    blocker,
    fileInputRef,
    form,
    handleLogoFile,
    handleSubmit,
    isCustomSizeInvalid,
    isLogoUrlInvalid,
    isSubmitDisabled,
    moveSection,
    previewBranding,
    removeResourceLink,
    textLanguages,
    update,
    updateResourceLinkHref,
    updateResourceLinkLabel,
    updateText
  };
};

export type BrandingEditor = ReturnType<typeof useBrandingForm>;
