import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button, ListboxDropdown, SearchBar } from '@douglasneuroinformatics/libui/components';
import type { ListboxDropdownOption } from '@douglasneuroinformatics/libui/components';
import { useTranslation } from '@douglasneuroinformatics/libui/hooks';
import type { Language } from '@opendatacapture/schemas/core';
import type { TranslatedInstrumentInfo } from '@opendatacapture/schemas/instrument';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { getAdministrationChoice } from '@/utils/administration-choice';
import { sortInstrumentsByTitle } from '@/utils/instrument-order';

import { InstrumentCard } from '../InstrumentCard';
import { InstrumentKindDropdown } from './InstrumentKindDropdown';
import { InstrumentLanguageDropdown } from './InstrumentLanguageDropdown';

import type { InstrumentShowcaseKindOption } from './InstrumentKindDropdown';
import type { InstrumentShowcaseLanguageOption } from './InstrumentLanguageDropdown';

/**
 * The instruments a user may pick. Given `allowedLanguages`, each card offers the languages it may
 * be opened in — narrowed to those — and hands the chosen one to `onSelect`, so a choice costs the
 * user no extra step. Without them no card offers a language and `onSelect` receives none.
 */
export const InstrumentShowcase: React.FC<{
  allowedLanguages?: readonly Language[];
  data: TranslatedInstrumentInfo[];
  onSelect: (instrument: TranslatedInstrumentInfo, language?: Language) => void;
}> = ({ allowedLanguages, data: availableInstruments, onSelect }) => {
  const { resolvedLanguage, t } = useTranslation();
  const [filteredInstruments, setFilteredInstruments] = useState<TranslatedInstrumentInfo[]>(
    sortInstrumentsByTitle(availableInstruments)
  );
  const [selectedKinds, setSelectedKinds] = useState<InstrumentShowcaseKindOption[]>([]);
  const [selectedLanguages, setSelectedLanguages] = useState<InstrumentShowcaseLanguageOption[]>([]);
  const [selectedTags, setSelectedTags] = useState<ListboxDropdownOption[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [chosenLanguages, setChosenLanguages] = useState<{ [instrumentId: string]: Language }>({});
  const listRef = useRef<HTMLUListElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const tagOptions = useMemo<ListboxDropdownOption[]>(() => {
    return Array.from(new Set(availableInstruments.flatMap((item) => item.tags)))
      .map((item) => ({
        key: item,
        label: item
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [availableInstruments]);
  // Tags are in the interface language, so one selected before a switch may be absent from the menu, where
  // it could not be deselected. Only what the menu offers filters the list.
  const activeTags = useMemo(() => {
    return selectedTags.filter((selected) => tagOptions.some((option) => option.key === selected.key));
  }, [selectedTags, tagOptions]);
  const isFiltered = searchTerm !== '' || selectedKinds.length + selectedLanguages.length + activeTags.length > 0;

  const handleClearFilters = () => {
    setSearchTerm('');
    setSelectedKinds([]);
    setSelectedLanguages([]);
    setSelectedTags([]);
  };

  const languageChoice = useCallback(
    (instrument: TranslatedInstrumentInfo) => {
      if (!allowedLanguages) {
        return null;
      }
      const { language, languageOptions } = getAdministrationChoice(instrument, {
        allowedLanguages,
        preferredLanguage: resolvedLanguage
      });
      return { language: chosenLanguages[instrument.id] ?? language, languageOptions };
    },
    [allowedLanguages, chosenLanguages, resolvedLanguage]
  );

  useEffect(() => {
    const updatedFilteredInstruments = availableInstruments.filter(({ details, kind, supportedLanguages, tags }) => {
      if (selectedKinds.length && !selectedKinds.some(({ key }) => key === kind)) {
        return false;
      } else if (selectedLanguages.length && !selectedLanguages.some(({ key }) => supportedLanguages.includes(key))) {
        return false;
      } else if (activeTags.length && !activeTags.some(({ key }) => tags.includes(key))) {
        return false;
      }
      return (
        details.title.toUpperCase().includes(searchTerm.toUpperCase()) ||
        tags.join(', ').toUpperCase().includes(searchTerm.toUpperCase())
      );
    });
    setFilteredInstruments(sortInstrumentsByTitle(updatedFilteredInstruments));
    setHighlightedIndex(0);
  }, [activeTags, availableInstruments, selectedKinds, selectedLanguages, searchTerm]);

  useEffect(() => {
    const items = listRef.current?.querySelectorAll<HTMLElement>('[data-instrument-index]');
    items?.[highlightedIndex]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [highlightedIndex]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === 'Enter') {
        // Enter on a button inside a card would otherwise click it too, which opens that card.
        event.preventDefault();
        const instrument = filteredInstruments[highlightedIndex];
        if (instrument) {
          onSelect(instrument, languageChoice(instrument)?.language);
        }
        return;
      }
      if (filteredInstruments.length === 0) {
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setHighlightedIndex((prev) => Math.min(prev + 1, filteredInstruments.length - 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setHighlightedIndex((prev) => Math.max(prev - 1, 0));
      }
    },
    [filteredInstruments, highlightedIndex, languageChoice, onSelect]
  );

  return (
    <div
      className="flex flex-col gap-5"
      data-testid="instrument-showcase"
      role="toolbar"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <SearchBar
          className="w-full grow"
          data-testid="instrument-search-bar"
          value={searchTerm}
          onValueChange={setSearchTerm}
        />
        <div className="flex w-full items-center gap-2.5 lg:w-auto">
          <div className="grow lg:grow-0" data-testid="instrument-kind-filter">
            <InstrumentKindDropdown selected={selectedKinds} setSelected={setSelectedKinds} />
          </div>
          <div className="grow lg:grow-0" data-testid="instrument-tag-filter">
            <ListboxDropdown
              // At least the button's width but as wide as the longest tag, and no taller than the
              // room below the button, scrolling past that: there can be dozens of tags.
              contentClassName="max-h-(--radix-dropdown-menu-content-available-height) min-w-(--radix-dropdown-menu-trigger-width) overflow-y-auto"
              options={tagOptions}
              selected={activeTags}
              setSelected={setSelectedTags}
              title={t('core.tags')}
            />
          </div>
          <div className="grow lg:grow-0" data-testid="instrument-language-filter">
            <InstrumentLanguageDropdown selected={selectedLanguages} setSelected={setSelectedLanguages} />
          </div>
        </div>
      </div>
      {filteredInstruments.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-12 text-center" data-testid="instrument-showcase-empty">
          <p className="text-muted-foreground text-sm">
            {isFiltered
              ? t({
                  en: 'No instruments match your search.',
                  es: 'Ningún instrumento coincide con su búsqueda.',
                  fr: 'Aucun instrument ne correspond à votre recherche.'
                })
              : t({
                  en: 'No instruments are available.',
                  es: 'No hay instrumentos disponibles.',
                  fr: 'Aucun instrument n’est disponible.'
                })}
          </p>
          {isFiltered && (
            <Button
              data-testid="instrument-showcase-clear-filters"
              size="sm"
              variant="outline"
              onClick={handleClearFilters}
              // The showcase takes Enter to open the highlighted instrument, which would swallow this
              // button's own Enter.
              onKeyDown={(event) => event.stopPropagation()}
            >
              {t({ en: 'Clear Filters', es: 'Borrar los filtros', fr: 'Effacer les filtres' })}
            </Button>
          )}
        </div>
      )}
      <ul className="flex flex-col gap-5" ref={listRef}>
        <AnimatePresence mode="popLayout">
          {filteredInstruments.map((instrument, i) => {
            const choice = languageChoice(instrument);
            return (
              <motion.li
                layout
                animate={{ opacity: 1, y: 0 }}
                data-instrument-index={i}
                // Under reduced motion a move is instant, so a card would jump aside before it had faded.
                exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 80 }}
                initial={{ opacity: 0, y: 80 }}
                key={instrument.id}
                transition={{ bounce: 0.2, delay: 0.15 * i, duration: 1.5, type: 'spring' }}
              >
                <InstrumentCard
                  highlighted={i === highlightedIndex}
                  instrument={instrument}
                  language={choice?.language}
                  languageOptions={choice?.languageOptions}
                  onClick={() => onSelect(instrument, choice?.language)}
                  onLanguageChange={(language) => {
                    setChosenLanguages((previous) => ({ ...previous, [instrument.id]: language }));
                  }}
                />
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </div>
  );
};
