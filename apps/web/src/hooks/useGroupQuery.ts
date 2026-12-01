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

export function useGroupQuery(groupId: null | string | undefined) {
  return useQuery(groupQueryOptions(groupId));
}
