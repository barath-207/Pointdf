# Pointdf

A localhost PDF viewer and handwritten study canvas based on the supplied Arena AI prototype. It uses Python's standard library for the local server, and pinned PDF.js/Google Fonts CDN assets in the browser.

## Run

```bash
./start.sh
```

This starts Pointdf at `http://127.0.0.1:8000` and opens the viewer. Requires Python 3.

## Open an ICAI PDF from another application

A normal URL with a page fragment is supported:

```text
https://resource.cdn.icai.org/12345file.pdf#page=40&zoom=125,0,300
```

Install the Linux URL scheme handler once:

```bash
./install-desktop-handler.sh
```

Then another app can open:

```text
pointdf://open?url=https%3A%2F%2Fresource.cdn.icai.org%2F12345file.pdf%23page%3D40%26zoom%3D125%2C0%2C300
```

The OS dispatches that URL to `~/.local/bin/pointdf-open`, which forwards it to the running Pointdf process at localhost. The viewer receives the request and loads the PDF in its own PDF panel. Page and zoom fragments are honoured by PDF.js.

If your application can run a command, use:

```bash
~/.local/bin/pointdf-open 'https://resource.cdn.icai.org/12345file.pdf#page=40'
```

Or send a local request directly:

```bash
curl -X POST http://127.0.0.1:8000/api/open \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://resource.cdn.icai.org/12345file.pdf#page=40"}'
```

**Important:** Pointdf must be running before clicking an external link. Both the launch receiver and PDF proxy are restricted to `resource.cdn.icai.org`, rather than exposing a general-purpose proxy on localhost.

## Dependencies

The local server uses only Python's standard library. The browser loads PDF.js 3.11.174 and the handwriting fonts from version-pinned/public CDN endpoints, so an internet connection is needed to initialise the viewer and retrieve remote PDFs.
