# Security and privacy reports

This policy covers the independent [HUMANOIT Character Studio repository](https://github.com/PopeyeP1ay/Humanoit-Character-Studio), its release assets, browser editor, Companion, MCP bridge and setup tools.

## Report privately

Use **Security → Report a vulnerability** on this repository if available. If the option is absent, open a public issue containing only a request for the maintainer’s private contact channel. Do not describe the vulnerability or include sensitive information in a public issue. Contact the upstream project separately if a shared issue is confirmed.

Report accidental disclosures in release archives, exposed credentials, unexpected camera activity, unauthorized project access, pairing failures, package verification failures and installer or update concerns. Include the affected tag or commit, OS, browser, artifact name, safe reproduction steps and expected versus actual behavior. Use synthetic data and sanitized logs.

Never send tokens, passwords, private keys, live pairing codes, full project archives, face recordings, home-directory paths or private asset packages in an issue. If a credential may have been exposed, revoke or rotate it through its provider immediately and inspect its access history. Removing the file alone does not secure the credential.

## Local operation

Verify the exact editor address before connecting Companion or authorizing an MCP client. Review each request and disconnect unused integrations. Only activate the webcam when you intend to track motion. Stop tracking when finished and review browser camera permissions. Keep projects and package stores outside public working trees.

This is experimental software. Include the precise build identifier in reports. No long-term support or remediation deadline is promised. Use ordinary issues for reproducible nonsensitive bugs. Raise ownership or licensing concerns privately if they involve personal data or confidential agreements.
