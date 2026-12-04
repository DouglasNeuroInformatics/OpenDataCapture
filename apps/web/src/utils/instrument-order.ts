/**
 * Two instrument titles, in the order a reader scans a list of them. `localeCompare` rather than a
 * code-point comparison, which misplaces an accented title in the French and Spanish catalogs.
 */
export function compareInstrumentTitles(a: string, b: string): number {
  return a.localeCompare(b);
}

export function sortInstrumentsByTitle<TInstrument extends { details: { title: string } }>(
  instruments: readonly TInstrument[]
): TInstrument[] {
  return instruments.toSorted((a, b) => compareInstrumentTitles(a.details.title, b.details.title));
}
