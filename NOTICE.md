# Scoop Office

The WebAssembly adapter, editor commands, format tests, sample content and regression
fixtures are derived from [scoop-text](https://github.com/scoop-lang/scoop-text/tree/247e4792b4e8918b413409da0b4fbefa7600b250/examples/web-word-lite),
distributed under MIT or Apache-2.0. The shared Scoop code and format libraries
are pinned in the vendor/scoop-text submodule. See LICENSE-MIT and LICENSE-APACHE.

The web build includes Noto Sans CJK SC under the SIL Open Font License. The about
page links to its license and the notices for the Scoop SDK and dependent Cones.
The desktop application uses system fonts and links native Scoop and Skia libraries.

The document editor bundles unmodified [Liberation Sans and Liberation Serif 2.1.5](https://github.com/liberationfonts/liberation-fonts/releases/tag/2.1.5)
and [Carlito](https://github.com/google/fonts/tree/main/ofl/carlito) under the SIL
Open Font License 1.1. The fonts and their copyright and license notices are in
vendor/scoop-text/src/scoop.document.editor/src/fonts. The application ships the
notices in its licenses directory and the web build includes them in notices.zip.
