# Pass Recorder

A **100% client-side** microphone recorder for Chrome on Android and iPhone, and for Safari on iPhone. It records from the mic, keeps each take in the browser, and lets you download the file. There is no backend and nothing is uploaded.

Chrome records MP4/AAC when the browser supports it. Older Android Chrome builds fall back to WebM/Opus.

## Use

Open the GitHub Pages URL in Chrome on Android or iPhone:

1. Tap **Record** and allow the microphone.
2. Keep the page open for the whole pass. Phones stop capture if the browser is backgrounded or the screen locks.
3. Tap **Stop**. The recording stays in this browser and can be played back immediately.
4. Tap **Download** to save the file.

Radio mode is on by default. It turns off echo cancellation, noise suppression, and auto gain so satellite-pass audio stays closer to what the radio is playing.

## Local development

```bash
pnpm install
pnpm dev      # local static dev server
pnpm test     # format-selection tests
pnpm build    # type-check and build dist/
pnpm preview  # preview the production build
```

Microphone access needs a secure context: `localhost` during development, or HTTPS on GitHub Pages.

## Deploy to GitHub Pages

This repo includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) and uses `base: './'` in `vite.config.ts` so the built files load correctly under `https://<user>.github.io/<repo>/`.

1. Push this repository to a GitHub repository on the `main` branch.
2. Open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The workflow installs pnpm 12.31.0, runs `pnpm install --frozen-lockfile` against `pnpm-lock.yaml`, then `pnpm test`, `pnpm build`, and deploys `dist/`.
