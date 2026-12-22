# Third-Party Notices

Headwater bundles and distributes the third-party components listed below.
All other dependencies are permissively licensed (MIT, Apache-2.0, BSD,
ISC, Zlib, Unicode-3.0, CC0, Unlicense, etc.) and retain their copyright
and license headers inside their respective packages (npm packages in
`node_modules`, Rust crates in the Cargo registry). A full license audit
of every dependency is reproducible from the lockfiles.

## Fonts

### Fira Sans — SIL Open Font License 1.1

- Bundled at: `server/public/fonts/fira/`, `desktop/main/public/fonts/fira/`
- Copyright: Google Inc. (see the `OFL.txt` shipped next to the font files)
- License: SIL Open Font License 1.1 — full text in `public/fonts/fira/OFL.txt`
- Source: https://github.com/mozilla/Fira (files via Fontsource, https://fontsource.org)
- Replaces the previously bundled commercial "Motiva Sans" font, which was
  removed together with the likewise commercial "Helvetica" font files.

### Roboto — SIL Open Font License 1.1

- Bundled at: `server/public/fonts/roboto/`, `desktop/main/public/fonts/roboto/`,
  `sites/promo/public/fonts/roboto/`
- Copyright 2011 The Roboto Project Authors
  (https://github.com/googlefonts/roboto-classic)
- License: SIL Open Font License 1.1 — full text in `public/fonts/roboto/OFL.txt`
- Source: https://github.com/googlefonts/roboto-classic (files via
  https://github.com/google/fonts)
- Replaces the previously bundled "Inter" font (also SIL OFL 1.1).

## Emoji graphics — CC-BY-4.0 (attribution required)

### Twemoji (`@discordapp/twemoji`)

- Used by: `server/components/EmojiText.vue` and the emoji API endpoint
  (`/api/v1/emoji/<codepoint>`), which serves the SVG graphics.
- Code license: MIT (see the package's `LICENSE`).
- Graphics license: Creative Commons Attribution 4.0 International
  (CC-BY-4.0) — full text in `licenses/TWEMOJI-GRAPHICS-CC-BY-4.0.txt` and at
  https://creativecommons.org/licenses/by/4.0/
- Attribution: emoji graphics by Twemoji — originally copyright 2014–2021
  Twitter, Inc., fork maintained by Jason Sofonia & Justine De Caires
  (https://github.com/discord/twemoji, originally https://github.com/twitter/twemoji).
- Changes: the graphics are served through the emoji API endpoint; the SVG
  files themselves are unmodified.
- This attribution is also displayed in the application footer, as accepted
  by the licensor in the project's README ("Attribution Requirements").

## MPL-2.0 components (file-level copyleft)

The following unmodified dependencies are licensed under the Mozilla Public
License 2.0. The full license text is included in `licenses/MPL-2.0.txt`.
As required by MPL-2.0 section 3.3, the source code of each component is
available from its upstream repository (linked below); no modifications were
made to these components.

Server runtime (npm):

- shescape — https://github.com/ericcornelissen/shescape

Rust crates (desktop client, CLI, torrential):

- colored — https://github.com/mackwic/colored
- cssparser, cssparser-macros — https://github.com/servo/rust-cssparser
- selectors — https://github.com/servo/servo
- dtoa-short — https://github.com/upsuper/dtoa-short
- option-ext — https://github.com/soc/option-ext
- rustbreak — https://github.com/TheNeikos/rustbreak

## Apache-2.0 components

Apache-2.0 licensed dependencies (a large share of the Rust ecosystem, Prisma,
and others) retain their license and NOTICE files inside their packages. No
Apache-2.0 dependency bundled here ships a NOTICE file requiring reproduction
in this distribution; if one is added in the future it must be reproduced here.

## Project license

Headwater itself is licensed under AGPL-3.0 (see `LICENSE`), inherited from
the original Drop project. See `CREDITS.md` for the upstream attribution.
