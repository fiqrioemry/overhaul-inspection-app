# Reference Documents

Place the NDT request form reference here:

- `NDT_REQUEST.pdf` — the printed PT. Pertamina RU-III NDT/test request form used as the visual reference for the printable inspection request layout.

The client print page (`/inspection-requests/:id/print`, `client/src/pages/InspectionRequestPrintPage.tsx`)
reproduces this layout (A4 portrait): header with title + logo/date, info table
(User / Customer–Asset Holder / Execution–3rd Party | Request No. / NDT Type / Standard & Code),
a body with work instruction + SKETCH + REMARKS, and a 3-column signature section
derived from the request's signatory template.

Drop the real `NDT_REQUEST.pdf` into this folder to fine-tune the print layout against it.
