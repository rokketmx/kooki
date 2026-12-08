# Security Policy

kooki stores personal and health-related notes, so we take reports seriously.

- **Report privately** through GitHub's *Report a vulnerability* (Security tab). Please do not open public issues for security problems.
- No secrets live in this repository: AWS access goes through Amplify integrations with scoped permissions.
- Every user table is protected by Postgres row-level security.
- Meal photos are stored in a private bucket and expire automatically.
