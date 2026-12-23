# leocycle security policy

## Reporting a vulnerability

**Keep vulnerability details private.** Please leave them out of public issues, comments and pull requests.

[Request a private reporting channel](https://github.com/LeonardSchwier/leocycle/issues/new?title=Security%20contact%20request&body=Please%20provide%20a%20private%20channel%20for%20a%20security%20report.). This opens a **public issue**. Leave out attachments and logs. Use the title “Security contact request” and include only this message in the body.

> Please provide a private channel for a security report.

Wait for a repository maintainer to arrange a private channel before sending details. Please coordinate public disclosure with the maintainer.

## What to send privately

- The leocycle version or commit and your Linux distribution or browser version.
- The affected component, such as the local backend, sensor connection, trainer control or browser demo.
- What you expected, what happened and how it could affect riders or their data.
- The shortest safe steps to reproduce the problem, including any required settings.

Use synthetic ride and sensor data. If a log excerpt or screenshot is necessary, remove credentials, tokens, device identifiers, health data and location history before sharing it.

## Testing safely

Test only on systems and devices you have permission to use. Prefer simulated sensors when possible. If the issue could cause an unexpected change in trainer resistance, describe what you observed without trying to reproduce it with a rider on the trainer.
