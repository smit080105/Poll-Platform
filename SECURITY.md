# Security Policy

PollWave handles ballots, so we treat security and privacy reports as a priority.

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report privately through GitHub's [private vulnerability reporting](https://github.com/smit080105/Poll-Platform/security/advisories/new). Include:

- A description of the issue and its impact
- Steps to reproduce, or a proof of concept
- Affected version or commit

You can expect an acknowledgement within 3 business days and a status update within 10 business days. Please allow a reasonable window for a fix before public disclosure.

## Scope

We are especially interested in reports that:

- Link a user account to a ballot choice (the `Participation` / `Ballot` separation)
- Reveal turnout or results before a poll closes
- Allow more than one ballot per account, or voting outside the poll window
- Bypass authentication, role checks, or private-poll access
- Expose refresh tokens, password-reset tokens, or verification tokens

## Known limitations

PollWave reduces direct identity-to-choice exposure in the application database. It is **not** a cryptographic voting system, and it does not protect against timing analysis, infrastructure-level logs, or a compromised server or database administrator. Reports that rely solely on these documented limitations are out of scope.

## Supported versions

Only the latest release on `main` receives security fixes.
