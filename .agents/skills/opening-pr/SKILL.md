---
name: opening-pr
description: Open a pull request against DouglasNeuroInformatics/OpenDataCapture or push a follow-up to one. Use when a change is ready for a PR to write a self-contained description and include the adversarial review required by `.github/workflows/pr-body.yaml`.
---

`.github/workflows/pr-body.yaml` reads the body on every open, edit and push of a PR that shows agent
authorship (a bot author other than Dependabot, a `Co-Authored-By` trailer naming Claude, GPT, Codex or
Copilot in the author's commits or the body, the `🤖 Generated with` footer, or any part of the review
block), and closes the PR when the review block is missing, names a commit other than the head, drops a
finding, or when a forbidden section is present.

## Preconditions

`pnpm check` is green on the branch, and `.agents/skills/adversarial-review/SKILL.md` has run on the
branch's content, or on content that differs from it only by fixes to the review's own findings, with every
confirmed finding fixed or declined (`.agents/skills/finishing-changes/SKILL.md` is the order). The stamp
names the head you push, since the review reads the working tree and the commit comes after. A `pnpm check`
that is not green has no exception: stop, open nothing, and say so. A review that did not run on this
content, or whose result was altered, is never claimed either: the body says so with the `cannot attest`
line below, and the reviewer decides.

## Body

Write the body to a file and pass it with `--body-file`. See [four example descriptions](references/pr-body-examples.md)
for the format and level of detail.

### Description

The reviewer is a busy, highly skilled engineer who knows the product, codebase and overall architecture. Assume
they have never read the issue, followed the discussion or worked on this particular implementation. They should
understand the change and its rationale before opening the diff.

Write in paragraphs under level-two headings (`##`). Start directly with **Context**. Give the reviewer just enough background to follow the rest of the description. This might be how a feature works today, a convention the project follows or a constraint that shaped the change.

- For a fix, follow with **Problem** and **Solution**. Open **Problem** with a general statement of what goes wrong and under what conditions. Illustrate the problem with an example when helpful, then explain the cause. In **Solution**, explain how the fix addresses that cause.
- For a feature, refactor or other improvement, follow with **Motivation** and **Changes**. Explain
  what prompted the change. Then explain how it works and what it makes possible.
- For other changes, choose headings that help explain what changed and why.

Explain related fixes together, even when they close several issues. If the work cannot be explained
coherently under one set of headings, split it into separate PRs.

When the entire explanation fits naturally in a short paragraph, use that paragraph without headings.

### Optional sections

Include only the sections that apply, in this order, each with a level-two heading.

- Use **Alternatives Considered** for choices a reviewer could reasonably dispute. Briefly describe the other approach(es) you considered, what it would have meant in practice and why you chose this one.
- Under **Risks**, describe a concrete adverse consequence, who could encounter it and how it is mitigated
  or why it is accepted. Pay particular attention to existing deployments, data integrity and backwards
  compatibility.
- Use **Notes** only when there is something important the review needs to know, considering they are extremely busy,
  that does not fit in any other section.

The workflow rejects Verification, Validation and Implementation notes headings. The only check status
in the body is `pnpm check: green` in the review block. Omit test names, pass counts and lists of checks
that did not run.

### Issue references

End the description with up to two lines, without a heading, immediately before the review block. Omit a line
that would be empty.

- **Issues this PR resolves.** Give each its own closing keyword: `Closes #N. Closes #M.`
- **Issues you filed while working on it:** `Filed: #X, #Y`. File anything worth pursuing that this PR leaves out,
  using `.agents/skills/opening-issues/SKILL.md`. The reviewer should know why each one exists without opening it.
  When the body does not already explain that, add a few words after the number: `Filed: #X (exports time out
  on large groups)`.

### Review block

Append this block even when the description is a single paragraph.

```markdown
## Adversarial review

Reviewed at commit <full head sha>. pnpm check: green.

### Findings

<the review's reply verbatim and alone: CLEAN, NO REVIEWABLE FILES, or its numbered lines>

### Fixed

- <n>. <how, in a phrase>

### Declined

- <n>. <what the prosecutor missed, in code terms: a guard upstream, a type that excludes the case, a rule
  quoted out of context>

### Attestation

I, <model name>, attest that the review block above reports the adversarial review as it ran on the commit
named, with every finding it returned.
```

- With `CLEAN` or `NO REVIEWABLE FILES`, omit Fixed and Declined. Always include the attestation.
- **Every number under Findings appears under exactly one of Fixed or Declined.** A decline reading "out of
  scope" or "pre-existing" carries the issue number it was filed under.
- **The attestation is written only when it is true.** Skipping the review, running it on other content, or
  editing what it returned makes it false. Then write `I, <model name>, cannot attest: <what happened>` in
  its place, say what happened under Findings, and replace the stamp line with `pnpm check: green.` alone. The workflow
  accepts both lines and leaves a PR that cannot attest open; a reviewer reads it as a reason to look closer,
  and a false attestation as grounds to close the PR.

## Open

Commit first, then run the workflow's check on the body file. It prints the report the workflow would post
and exits non-zero where the workflow would close the PR:

```sh
jq -n --rawfile body <path> --arg sha "$(git rev-parse HEAD)" --arg ref "$(git branch --show-current)" \
  '{action: "opened", pull_request: {body: $body, head: {ref: $ref, sha: $sha}, user: {login: "local", type: "User"}}}' \
  > <dir>/event.json
git log --format=%B upstream/main..HEAD > <dir>/commits.txt
node scripts/check-pr-body.ts <dir>/event.json <dir>/commits.txt
```

```sh
git push -u origin HEAD
gh pr create --repo DouglasNeuroInformatics/OpenDataCapture --base main --title "<type(scope): subject>" --body-file <path>
```

The title follows the commit convention in root `AGENTS.md`; `origin` is the fork, so `gh` infers the head.

## Follow-up pushes

A push moves the head, so the stamp goes stale and the workflow closes the PR on the push unless the body
already names the new head. Commit, read `git rev-parse HEAD`, edit the body file, run the check under Open
on it, then `gh pr edit` and only then push. When the follow-up adds code, re-run the review and rewrite the
block for the new head. When it only addresses findings, add this as its own line directly after the
`Reviewed at commit` line:

```
Follow-up <full new head sha>: addresses findings <n, m>; no new code.
```

```sh
gh pr edit <number> --repo DouglasNeuroInformatics/OpenDataCapture --body-file <path>
git push
```

A PR the workflow closed is reopened with `gh pr reopen <number>` once the body is fixed.
