---
name: prioritizing-security-issues
description: Assign the priority of a potential security issue. Use for individual findings, GitHub issues and backlog reviews.
---

# Prioritizing Security Issues

Rate only outcomes you can trace concretely through the current code: who acts, what they do, and each step from there to the harm. A finding with no such outcome is not an issue. Neither is an outcome that:

- has no practical consequence;
- requires malice or gross negligence by an administrator, or by whoever operates or hosts the server, since they are fully trusted;
- is within the permissions an administrator granted, including what an instrument does when its author was allowed to create it;
- starts from an account compromised through no flaw in the platform (e.g., a reused or phished password, the lack of a second factor, a device left signed in), for which the user is responsible;
- is a loss or corruption of data with no unauthorized action behind it, which is a data integrity bug (`docs/en/5-reference/5.10-versioning.md`);
- no change to the platform would reasonably prevent or limit, such as a user acting under coercion or an assignment link sent to the wrong person.

Rate the impact and likelihood of each outcome on its own. A finding takes the highest priority among its outcomes, and that is its `Priority:` label.

| Impact / likelihood | Low          | Medium    | High      |
| ------------------- | ------------ | --------- | --------- |
| Catastrophic        | Very High    | Critical  | Critical  |
| Severe              | High         | Very High | Critical  |
| Significant         | Medium       | High      | Very High |
| Moderate            | Low          | Medium    | High      |
| Minor               | Not an issue | Low       | Medium    |

Two rules override the table:

- **Code execution:** a flaw that lets someone run code on the server is Critical at any likelihood. Creating an instrument, or changing the code of one, without permission is such a flaw, since the API runs instrument code. A series assembled from existing instruments is the exception, since the API writes its code.
- **Dependencies:** a vulnerability in anything a deployment runs (e.g., an npm package, a base image, Caddy) is not an issue when you can show that it is completely unreachable in a documented deployment. Otherwise it rates at least Medium.

## Impact

- **Catastrophic** covers irreversible harm at the scale of the instance (e.g., exposure of Highly Confidential data to people without an account; permanent and widespread loss or corruption of large amounts of important data across the instance).
- **Severe** covers irreversible harm to a group (e.g., exposure of its Highly Confidential data to other groups; permanent loss or corruption of large amounts of its important data).
- **Significant** covers substantial harm (e.g., an outage across an instance, even one that a person can cause at will).
- **Moderate** covers a disruption to one account, or a limited one to a group (e.g., a user prevented from logging in for a while).
- **Minor** covers a limited inconvenience or loss of privacy (e.g., username enumeration).
- **Negligible** covers a real but slight consequence. It is not an issue at any likelihood.

### Unauthorized Data Access

For information read, added, changed or deleted without authorization, start from this table. An instance normally serves one institution, and its groups are teams within it. Assume this when rating.

| Information         | Within the group or at a user's device | Across groups | Without an account |
| ------------------- | -------------------------------------- | ------------- | ------------------ |
| Highly Confidential | Significant                            | Severe        | Catastrophic       |
| Confidential        | Moderate                               | Significant   | Catastrophic       |
| Incidental          | Negligible                             | Negligible    | Minor              |

- **Highly Confidential:** what is collected about a subject (e.g., the answers in an instrument record, the files uploaded for it), and Confidential details of a subject exposed together with it.
- **Confidential:** details that identify a subject (e.g., name, date of birth, sex, a subject ID derived from identifying details, which can be matched to a person whose details are known); a subject's sessions and assignments; details of a user that are reasonably expected to be private (e.g., email, phone number, date of birth).
- **Incidental:** facts that carry little harm on their own (e.g., metadata, counts, the content of an instrument, a random identifier, unless it gives access by itself as an assignment's does, whether something exists, such as a username or a custom subject ID).

#### Discretionary Adjustment

Use your judgment to lower the baseline level by up to two, weighing factors such as these, and state what justifies each level lowered:

- The outcome is limited in scope.
- The practical harm is limited, given the data exposed and the people it was exposed to.
- The outcome could be attributed to user error.
- The behavior is documented in `docs/` or `.agents/docs/`, and a competent senior engineer who foresaw this outcome could reasonably have chosen it.

Where Highly Confidential data is read, changed or deleted, the first two do not apply and the level is lowered by one at most.

## Likelihood

Give substantial weight to unauthenticated access even when the incentive is small. Only an administrator can create an account, so rate deliberate misuse by a registered user as Low by default. Rate accidental misuse by a registered user as a separate outcome. Rate deliberate denial of service as Low, since there is little to gain from it.

- **High** applies to routine occurrences or readily triggered harm with few prerequisites (e.g., data exposure through a page displayed on the platform).
- **Medium** applies when harm depends on plausible circumstances, such as an ordinary mistake or a sophisticated adversary without a registered account.
- **Low** applies when harm requires exceptional circumstances or unlikely behavior (e.g., the harm requires a registered user to use the browser devtools).
