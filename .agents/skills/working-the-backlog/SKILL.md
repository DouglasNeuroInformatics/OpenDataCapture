---
name: working-the-backlog
description: Turn one bounded batch of the open issue backlog into pull requests — tend the operator's open PRs, check the issues within the operator's role against the code, propose each PR for the operator's individual approval, then implement the approved ones in parallel, one subagent and worktree each, stopping at five PRs in flight. Use only when the user invokes it by name.
disable-model-invocation: true
---

A maintainer reads and merges every pull request, so review is the bottleneck: a PR that conflicts with
another, or that rests on a misread issue, costs more review than its issue was worth.

- **The operator** is whoever invoked this skill: a busy engineer who knows the product's UI. By default,
  an explanation assumes they know neither this codebase nor the issue, even when they are a maintainer.
  Once their questions or answers show they know an area, explanations in that area match what they know.
- **Every `gh` call takes `--repo DouglasNeuroInformatics/OpenDataCapture`.** Only a fork is supported:
  `origin` is the operator's fork and `upstream` is that repository.
- **The cap is 5 open PRs authored by the operator**, drafts included.

## Roles

The operator is a **maintainer** when their login (`gh api user --jq .login`) is listed on the `*` line
of `.github/CODEOWNERS` on `upstream/main`. Every other operator is a **contributor**.

Either role can choose between fixes, challenge an issue, reconsider its scope, approve compatible
additions to APIs and data contracts, and approve a change that implements an established product or
permission policy. Only a maintainer can establish product direction or a new permission rule, and only a
maintainer can settle a `Needs Decision` issue, in conversation, within the eligibility rules of step 2.

A breaking change, as `docs/en/5-reference/5.10-versioning.md` defines one, is outside this workflow
for both roles, and the issue is skipped.

When a question that needs a maintainer comes up with a contributor, explain it to them and propose
referring it to the maintainers: a comment on the issue with what you found, the options and the one you
recommend, and the `Needs Decision` label (`gh issue edit <N> --add-label "Needs Decision"`). That
proposal is issue management (step 4). When GitHub refuses the label, say so in the comment.

## 1. Tend the open PRs

```sh
gh pr list --author @me --state open --json number,title,headRefName,labels
```

`.github/workflows/pr-status.yaml` gives every open PR exactly one `Status:` label. Read the labels once,
here: the workflow relabels on a schedule and when CI, Commitlint or PR Body completes, so the label of a PR
you have just acted on is stale. A `Status: Draft` PR is the operator's unfinished work: it holds a slot and
is left alone. Three labels mean the PR needs tending, and each is cleared before any new work:

- **`Status: CI Failing`.** Fix the check on the branch. A failure the PR did not cause is filed instead, as
  `.agents/skills/finishing-changes/SKILL.md` says, and the PR is not cleared.
- **`Status: Needs Rebase`.** Rebase the branch onto `upstream/main` and push with `--force-with-lease`. A
  conflict resolved by hand adds code, so `.agents/skills/finishing-changes/SKILL.md` runs again from its
  first step.
- **`Status: Waiting on Author`.** A reviewer requested changes or left a thread unresolved. Make the change,
  or reply with why not. A consequential question in the thread is taken to the operator as a Decisions
  question (step 4) before you reply. After a reply that pushes nothing, request the review again
  (`gh pr edit <N> --add-reviewer <login>`), since the label moves on a push or a new request and never on a
  reply. A PR where your reply is already the last word is cleared, whatever its label says.

Every push follows "Follow-up pushes" in `.agents/skills/opening-pr/SKILL.md`: a push whose new head the body
does not already name closes the PR.

The batch has as many slots as the cap less your open PRs. It has none when a PR is left that you could not
clear: go to step 6 and name the PR and what blocks it.

## 2. List the candidates

```sh
gh issue list --state open --limit 500 --json number,title,labels,createdAt \
  --search 'no:assignee -label:"Needs Decision" -label:Discussion -label:"Needs Info" -label:Upstream'
```

For a maintainer, drop `-label:"Needs Decision"` from the search. Keep an issue with a `Difficulty:` label:
any of them for a maintainer, and `Difficulty: Low` or `Difficulty: Medium` for a contributor, whatever the
issue's type. Order by priority label from `Priority: Critical` to `Priority: Low`, oldest first within one
priority. Then drop an issue when:

- **An open PR closes or mentions it**
  (`gh pr list --state open --limit 200 --json number,title,body,closingIssuesReferences,files`; step 3 reads
  `files` from the same output).
- **A comment on it says someone is working on it.**
- **A closed, unmerged PR of yours references it**
  (`gh pr list --author @me --state closed --limit 1000 --json number,mergedAt,closingIssuesReferences`),
  unless a maintainer has since asked for another attempt.

## 3. Pick for zero conflicts

A file is **taken** when an open PR changes it, whoever opened that PR and draft or not, or when an issue
already picked will change it.

Walk the candidates in order. Read each issue and the code until you can say what actually happens, why, and
who is affected, and can name the fix's **footprint**: every file it will change, counting the unit tests
beside the source and any `testing/src/specs/` file. An issue the code contradicts becomes a proposal that
challenges it or an issue-management proposal ("Issues that need no PR"), not a pick. Otherwise, one of three
things follows:

- **Clear.** No file in the footprint is taken: pick the issue, and its footprint becomes taken.
- **Shares a file with a pick.** When the two issues form one coherent change and the PR as a whole still
  fits its difficulty label (`gh label list` prints each label's description), the issue joins that pick's
  PR. Otherwise it waits for a later batch.
- **Shares a file with an open PR.** Skip it; it returns when that PR merges.

A pick with the issues joined to it fills one slot. Stop walking when the slots are full. Then read on only
for candidates that concern the same screen, form or module as a pick, and join those that form one coherent
change with it, since nothing else can touch them until that PR merges. A slot no candidate fills stays
empty: the filter is never relaxed to fill it.

## 4. Propose each PR

Propose the picks one at a time, in priority order, each in its own message. Change no code before the
operator has considered every proposal in the batch. Each proposal has this shape:

1. **The issue numbers and a descriptive title**, saying what is wrong or missing in the words of the
   people it affects.
2. **Context.** The familiar workflow the behaviour sits in: who does what, and where they meet it, such as a
   screen, an endpoint, a command or a build step.
3. **Problem.** What happens, why it happens, and who is affected. The operator can judge the proposal
   without opening the issue.
4. **Exactly one further heading.**
   - **Decisions**, plural even for one question, when a consequential choice remains. Ask one question at a
     time: the options, what each means for the people affected, and the one you recommend with its reason.
     Wait for the answer before raising the next question.
   - **Proposed Change**, when there is no real choice: the change and its effect on those people.
5. **One line asking for approval** to implement the change and open a PR. An answer that only chooses an
   option leaves approval pending.

`references/proposal-examples.md` has one proposal of each kind. A slot emptied by a declined proposal, or by
anything after approval, stays empty in this batch.

Issue management follows the same shape, with its own approval for each proposed action: a closure, a
correction, a relabelling, or a request for information.

## 5. Implement the approved PRs

Approval of a proposal covers creating its worktree, delegating it, implementing it, `pnpm check`, the
adversarial review, the commit, the push to `origin`, opening the PR and removing the worktree. Nothing
further is asked before the PR is published: the operator reviews it on GitHub like any other.

- **One worktree and one subagent per approved PR, all in parallel.** Create each worktree as
  `.agents/skills/working-in-worktrees/SKILL.md` says. Never let the subagent tool make the subagent's
  worktree, as Claude Code's `isolation: "worktree"` does: that is a throwaway branch the hooks never set up.
  Each brief names the worktree's path and branch, the issues, their footprint, the approved proposal with
  the operator's answers, this file and the worktrees skill.
- **One commit per issue**, in a shared PR too, since each `fix`, `feat` or `perf` commit is one changelog
  entry. The body gives every issue its own keyword (`Closes #1. Closes #2.`); GitHub links only the number
  directly after one.
- **A file outside the footprint is checked before it is touched.** Query the open PRs again. Not taken: go
  on, and it joins the footprint. Taken: the PR pauses.
- **Only the affected PR pauses**, when evidence invalidates the issue's premise or the approved approach,
  the scope changes substantially, or a choice needs a maintainer's authority or would be costly to reverse
  after merge. The subagent stops and reports the question, leaving its worktree as it is. Take each
  question to the operator as a Decisions question, one at a time, and send the answer back to that
  subagent. Every other choice is the subagent's; one a reviewer could reasonably dispute goes under
  **Alternatives Considered** in the PR body.
- **Finish with `.agents/skills/finishing-changes/SKILL.md`**, which ends by opening the PR. An issue whose
  `pnpm check` cannot be brought green gets no PR.
- **Confirm the PR is still open a minute after it opens** (`gh pr view <N> --json state`).
  `.github/workflows/pr-body.yaml` closes a PR whose body it rejects, with a comment saying why.
- **Remove the worktree once the PR is confirmed open, and keep the branch**
  (`wt remove <branch> --no-delete-branch`); step 1 of a later batch needs the branch. After a failure or
  an interruption, a worktree with unfinished work stays in place.
- **Merging is the maintainers'.** Another author's PR or branch is never pushed to, even to clear a conflict
  with one of yours.

## 6. Report

One line per item, then stop.

- **PR opened**: its URL and the issues it closes.
- **PR tended**: what was done, or why it could not be cleared.
- **PR paused or left unfinished**: its worktree's path, and the question or failure that stopped it.
- **Issue closed**: the evidence.
- **Issue referred to the maintainers, commented on or relabelled**: why, and any label GitHub refused.
- **Issue declined, skipped or abandoned, and each empty slot**: why.

## Issues that need no PR

- **Already fixed.** You can name the merged commit or PR that fixed it: close the issue with that reference.
- **Duplicate.** It duplicates an open issue: close it with `gh issue close <N> --duplicate-of <M>`.
- **Anything softer**, such as a bug you could not reproduce: comment once with what you tried, add
  `Needs Info`, and leave it open.
- **Wrong difficulty.** Correct the label by the rule in `.agents/skills/opening-issues/SKILL.md` and say why
  in a comment; step 2 then decides whether the issue is still a candidate.
