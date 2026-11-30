# Contributing

Open an issue describing the problem and expected behavior before proposing a broad architecture change. For a small fix, include the reproduction and validation in the pull request.

1. Use Node.js 24+ and run `npm ci`.
2. Keep changes focused; update the relevant documentation.
3. Run `npm run build` and `npm test`.
4. Add regression coverage for authorization, accounting, retry or state-transition changes.
5. Do not commit `.env`, signing keys, OAuth credentials, database snapshots, session cookies or production logs.

Contract changes require explicit review of authorization, percentage totals, rounding, replay protection, external calls and existing deployment compatibility. A local test result does not approve deployment. Do not run paid transactions or provider load tests as part of CI.

Use mocks and temporary databases. Do not use other people's accounts or funds for tests. Follow SECURITY.md for suspected vulnerabilities.
