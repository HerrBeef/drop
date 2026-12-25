<div align="center">
<img src="./desktop/headwater.svg" width="120"/>
<h1>Headwater</h1>
<p><em>An open-source game distribution platform</em></p>
</div>

<div align="center">

[![GitHub License](https://img.shields.io/badge/AGPL--3.0-red?style=for-the-badge)](LICENSE)

</div>

## Current Status

Very early alpha stage, do not use yet in production. 

## What is Headwater

Headwater is an open-source game distribution platform. It's designed to distribute and share DRM-free games quickly, all while being incredibly flexible, beautiful, and fast

Headwater is a fork and rebrand of [Drop](https://github.com/Drop-OSS/drop) by the Drop-OSS contributors. See [CREDITS.md](CREDITS.md) for full attribution.

## Philosophy

1. Headwater is flexible. While abstractions and interfaces can complicate the codebase, the flexibility is worth it.
2. Headwater is secure. The nature of Headwater means an instance can never be accessible without authentication. In line with #1, Headwater also supports a huge variety of authentication mechanisms, from username/password to SSO.
3. Headwater is user-friendly. The interface is designed to be clean and simple to use, with advanced features available to users who want them.

## Deployment

See the documentation in [sites/docs](sites/docs) for deployment instructions.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for build instructions, development setup, and contribution guidelines.

## Translation

Translation files are located in the [server/i18n/locales](server/i18n/locales) folder. Use [en_us.json](server/i18n/locales/en_us.json) as a reference.

## Credits

Headwater is built on the shoulders of the original [Drop](https://github.com/Drop-OSS/drop) project. See [CREDITS.md](CREDITS.md) for detailed attribution and license information, and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for bundled third-party components (fonts, emoji graphics, copyleft dependencies) and their license texts.
