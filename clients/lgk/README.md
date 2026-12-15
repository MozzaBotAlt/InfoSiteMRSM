# MRSM Langkawi display

This folder contains the existing InfoSiteMRSM Langkawi frontend. The display
layout, styles, TV playback recovery, prayer widgets, event countdowns, and
admin editor are retained.

The frontend reads and saves its existing JSON feed through the GAPIM Render
backend at `/infositemrsm/api/data`. Set the public backend base in the
repository-root `api-config.js`; do not put credentials in the client config.

Before switching from the legacy API, export its current feed and import it for
the `mrsm` tenant in the new backend. See [`backend-template/README.md`](../../backend-template/README.md)
for provisioning and API setup.

Open the display through the root access-code gateway. The client folder's
browser guard checks for a valid token assigned to the `mrsm` client. Press `0`
five times within three seconds on any client page to unpair and return to the
gateway.
