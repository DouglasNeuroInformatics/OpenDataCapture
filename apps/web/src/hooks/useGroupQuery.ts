import { $Group } from '@opendatacapture/schemas/group';
import { queryOptions, useQuery } from '@tanstack/react-query';
import axios from 'axios';

/** The prefix every group query is keyed under, for invalidating each group at once. */
export const GROUP_QUERY_KEY = 'group';

export const groupQueryOptions = (groupId: null | string | undefined) => {
  return queryOptions({
    enabled: Boolean(groupId),
    queryFn: async () => {
      const response = await axios.get(`/v1/groups/${groupId}`);
      return $Group.parseAsync(response.data);
    },
    queryKey: [GROUP_QUERY_KEY, groupId]
  });
};

export type UseGroupQueryOptions = {
  /**
   * How long the group stays fresh, in milliseconds. `Infinity` stops the refetch React Query would
   * otherwise run whenever the user returns to the tab — which matters wherever a failed one would
   * throw the page away, since queries throw on error.
   */
  staleTime?: number;
  /**
   * Whether a failed read reaches the router error boundary, as every query does by default. A page
   * that only decorates itself with the group passes false and reads `data` as undefined instead.
   */
  throwOnError?: boolean;
};

export function useGroupQuery(groupId: null | string | undefined, options: UseGroupQueryOptions = {}) {
  // Spread rather than destructured: a key written as `undefined` still overwrites the client-wide
  // default, and `throwOnError: undefined` resolves to false — so destructuring would quietly stop
  // every caller that passes no options from reaching the router error boundary.
  return useQuery({ ...groupQueryOptions(groupId), ...options });
}
