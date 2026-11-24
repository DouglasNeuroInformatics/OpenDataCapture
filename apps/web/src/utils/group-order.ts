export function sortGroupsByName<TGroup extends { name: string }>(groups: readonly TGroup[]): TGroup[] {
  return groups.toSorted((a, b) => a.name.localeCompare(b.name));
}
