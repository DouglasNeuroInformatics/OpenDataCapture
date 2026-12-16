# PR body examples

These four fictional PR descriptions follow [the opening-pr skill](../SKILL.md). Each ends where the
`## Adversarial review` block would begin.

## A fix for paginated exports

```markdown
## Context

In the Data Hub, users can filter the Subjects table and export the instrument records associated with the matching subjects in CSV, Excel or JSON format. The table is paginated, allowing users to control how many subjects are displayed per page.

## Problem

Currently, exports include only the subjects displayed on the current page. For example, if a researcher applies a filter matching 42 subjects and the table displays 10 subjects per page, exporting from the first page silently excludes the records of the remaining 32 subjects.

This occurs because the export function determines which subjects to include after both filtering and pagination have been applied.

## Solution

The export function now selects subjects after filtering and before pagination. This applies to all three export formats.

Closes #1234. Closes #1235.
```

## A date filter fix with a choice of timezone

```markdown
## Context

In the Data Hub, users can filter the Subjects and Instruments tables by when data was last collected by specifying a minimum and maximum date. The platform currently presents and operates on the UTC calendar dates, regardless of the browser's timezone.

## Problem

Currently, the filter treats the maximum date as midnight UTC at the beginning of that day, so data collected after midnight UTC on that date is incorrectly excluded. For example, if a user selects January 1 through January 31, data collected at noon UTC on January 31 is excluded.

This is caused by the date picker representing the last day of the month as midnight at the beginning of that day.

It is also potentially unintuitive for filters to be applied based on UTC rather than the browser's timezone.

## Solution

The maximum date filter now matches all data collected before, but not at, midnight UTC on the day after the selected maximum date.

## Alternatives Considered

I also considered calculating the maximum date in the browser's timezone, but kept UTC for consistency with the rest of the platform. I opened an issue to discuss whether the platform should display and filter dates in the user's local timezone instead of UTC.

Closes #1236.

Filed: #1237
```

## A UI feature that adds a field to an existing API response

```markdown
## Context

In the Data Hub, users can sort and filter the Subjects table by the date on which data was last collected for each subject.

## Motivation

In longitudinal studies, researchers may want to identify subjects based on when data was first collected. For example, a researcher may want to find all subjects who completed their first assessment after January 1st.

## Changes

The Subjects table now includes a “First Collected” column that users can sort and filter in the same way as “Last Collected”. `GET /v1/instrument-records/summary/by-subject` now returns each subject's earliest collection date as `firstCollectedAt`. As with `lastCollectedAt`, the API considers only records the user can view in the selected group and returns `null` if none of those records have a collection date.

## Risks

Our versioning policy allows additions to API responses. Clients that reject unknown fields will fail to parse the response even if they make no changes to their requests. These clients will need to accept `firstCollectedAt` before the API is upgraded.

Closes #1238.
```

## A correction to a translation

```markdown
The French confirmation dialog for deleting a group previously asked whether to delete a subject.
It now asks « Supprimer le groupe ? ».

Closes #1239.
```
