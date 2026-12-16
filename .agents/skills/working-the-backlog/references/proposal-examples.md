# Proposal examples

Two invented proposals about the Data Hub, in the shape step 4 of `../SKILL.md` gives. They show the length
and the level of explanation, not real issues.

## With Decisions

### #1234 — Data Hub date filters exclude subjects collected on the last selected day

**Context**

In the Data Hub, users can filter the Subjects and Instruments tables by when data was last collected by specifying a minimum and maximum date. The platform currently presents and operates on the UTC calendar dates, regardless of the browser's timezone.

**Problem**

Currently, the filter treats the maximum date as midnight UTC at the beginning of that day, so data collected after midnight UTC on that date is incorrectly excluded. For example, if a user selects January 1 through January 31, data collected at noon UTC on January 31 is excluded.

This is caused by the date picker representing the last day of the month as midnight at the beginning of that day.

It is also potentially unintuitive for filters to be applied based on UTC rather than the browser's timezone.

**Decisions**

1. **Should we filter based on UTC or local calendar days?**
   - A. **Use UTC calendar days (recommended).** Results are consistent across users and match the existing convention.
   - B. **Use local calendar days.** This may be more intuitive for individual users, but a researcher in Montreal and one in London could therefore select the same dates, see the same collection dates in the table, and receive different results.

## With a Proposed Change

### #1235 — Data Hub exports omit subjects on other pages of the table

**Context**

In the Data Hub, users can filter the Subjects table and export the instrument records associated with the matching subjects in CSV, Excel or JSON format. The table is paginated, allowing users to control how many subjects are displayed per page.

**Problem**

Currently, exports include only the subjects displayed on the current page. For example, if a researcher applies a filter matching 42 subjects and the table displays 10 subjects per page, exporting from the first page silently excludes the records of the remaining 32 subjects.

This occurs because the export function determines which subjects to include after both filtering and pagination have been applied.

**Proposed Change**

Determine which subjects to include in the export after applying the table filters but before applying pagination. This would ensure that all matching subjects are included, regardless of the current page or page size, across all three export formats.

Proceed with this change?
