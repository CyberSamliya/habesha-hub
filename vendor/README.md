# Third-party libraries (self-hosted)

The site's Content Security Policy only allows scripts from this domain, so these
libraries are hosted here instead of loading from a CDN. They are loaded only by
the pages that need them, and only when a visitor uses the feature.

| File | Library | Version | License | Source |
|---|---|---|---|---|
| `jspdf-4.2.1.umd.min.js` | jsPDF (PDF with selectable text) | 4.2.1 | MIT (`jspdf-LICENSE.txt`) | npm `jspdf@4.2.1`, `dist/jspdf.umd.min.js` |
| `docx-9.8.1.iife.js` | docx (editable Word .docx) | 9.8.1 | MIT (`docx-LICENSE.txt`) | npm `docx@9.8.1`, `dist/index.iife.js` |

`qrcode-generator-2.0.4.js` (MIT, npm `qrcode-generator@2.0.4`, `dist/qrcode.js`, license in the file header) draws the
QR codes on Habesha Free Finds. It loads only when a visitor asks for a QR code or a share picture.

To update: install the new version with `npm install --ignore-scripts`, copy the same
files, rename with the new version, and update the paths in `resume.js`.
