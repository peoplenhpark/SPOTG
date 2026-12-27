# PDF.js

[Mozilla PDF.js](https://github.com/mozilla/pdf.js), distributed as [pdfjs-dist 5.6.205](https://www.npmjs.com/package/pdfjs-dist/v/5.6.205). The viewer loads these files locally and the service worker caches them with the app.

- `legacy/build/pdf.min.mjs` and `legacy/build/pdf.worker.min.mjs` are served with the extension `.js` for static hosting. See [LICENSE](LICENSE).
- `cmaps/Adobe-Korea1-UCS2.bcmap` provides Korean character mapping. See [LICENSE_CMAPS](LICENSE_CMAPS).
- `wasm/openjpeg_nowasm_fallback.js` decodes JPEG 2000 images. See [LICENSE_PDFJS_OPENJPEG](LICENSE_PDFJS_OPENJPEG) and [LICENSE_OPENJPEG](LICENSE_OPENJPEG).

