# refreshWeb

`refreshWeb` can open configured websites in a real browser and refresh them automatically by interval or at fixed times.

## Requirements

- Node.js 18 or newer
- npm

## Install

```bash
npm install
```

Playwright may also ask to install its browser:

```bash
npx playwright install chromium
```

## Configure

Edit `config/sites.json`.

```json
{
  "browser": {
    "headless": false,
    "slowMo": 0
  },
  "settings": {
    "defaultEntryPage": "https://example.com",
    "defaultRefreshEverySeconds": 60,
    "defaultEntryPageHistory": [
      "https://example.com"
    ]
  },
  "sites": [
    {
      "name": "My site",
      "url": "https://example.com",
      "enabled": true,
      "refreshEverySeconds": 60,
      "refreshAt": []
    }
  ]
}
```

Settings options:

- `defaultEntryPage`: Default page to open when a site does not set `url`. If no site is enabled, this page is opened by itself.
- `defaultRefreshEverySeconds`: Default refresh interval in seconds when a site does not set `refreshEverySeconds`. Set to `0` to disable interval refresh by default.
- `defaultEntryPageHistory`: Recent default entry pages. The settings command keeps this list deduplicated and limited to 10 records.

Site options:

- `name`: Display name in logs.
- `url`: Website address. `https://` is added automatically if omitted. If omitted, `settings.defaultEntryPage` is used.
- `enabled`: Set to `false` to skip this website.
- `refreshEverySeconds`: Refresh interval in seconds. Set to `0` to disable interval refresh. If omitted, `settings.defaultRefreshEverySeconds` is used.
- `refreshAt`: Fixed daily refresh times in `HH:mm` format, for example `["09:00", "13:30"]`.

You can use both `refreshEverySeconds` and `refreshAt` on the same site.

## Settings

Show current settings:

```bash
npm run settings -- show
```

Set the default entry page and default refresh interval:

```bash
npm run settings -- set --page https://example.com --refresh 60
```

Every saved default entry page is moved to the front of `defaultEntryPageHistory`. The history keeps at most 10 records.

## Run

```bash
npm start
```

The program opens one browser tab for each enabled site. Press `Ctrl+C` in the terminal to stop it.

## Validate

```bash
npm run check
```
