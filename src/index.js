const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.resolve(__dirname, '../config/sites.json');
const ONE_SECOND = 1000;
const DEFAULT_SETTINGS = {
  defaultEntryPage: '',
  defaultRefreshEverySeconds: 0,
  defaultEntryPageHistory: [],
};

function readConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    throw new Error(`Config file not found: ${CONFIG_PATH}`);
  }

  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const config = JSON.parse(raw);

  if (!Array.isArray(config.sites)) {
    throw new Error('Config error: "sites" must be an array.');
  }

  config.settings = normalizeSettings(config.settings || {});

  return config;
}

function writeConfig(config) {
  fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`);
}

function normalizeSettings(settings) {
  const defaultEntryPage =
    typeof settings.defaultEntryPage === 'string' ? settings.defaultEntryPage.trim() : '';
  const defaultEntryPageHistory = Array.isArray(settings.defaultEntryPageHistory)
    ? settings.defaultEntryPageHistory
        .filter((entry) => typeof entry === 'string' && entry.trim() !== '')
        .map((entry) => entry.trim())
        .filter((entry, index, entries) => entries.indexOf(entry) === index)
        .slice(0, 10)
    : [];
  const defaultRefreshEverySeconds = Number(settings.defaultRefreshEverySeconds || 0);

  if (!Number.isFinite(defaultRefreshEverySeconds) || defaultRefreshEverySeconds < 0) {
    throw new Error('Config error: "settings.defaultRefreshEverySeconds" must be 0 or a positive number.');
  }

  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    defaultEntryPage,
    defaultRefreshEverySeconds,
    defaultEntryPageHistory,
  };
}

function normalizeUrl(url) {
  if (typeof url !== 'string' || url.trim() === '') {
    throw new Error('Site url cannot be empty.');
  }

  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  return `https://${trimmed}`;
}

function validateTimeText(timeText) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(timeText);
}

function secondsUntil(timeText, now = new Date()) {
  if (!validateTimeText(timeText)) {
    throw new Error(`Invalid refreshAt value "${timeText}". Use HH:mm, for example "09:30".`);
  }

  const [hours, minutes] = timeText.split(':').map(Number);
  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);

  if (target <= now) {
    target.setDate(target.getDate() + 1);
  }

  return Math.ceil((target.getTime() - now.getTime()) / ONE_SECOND);
}

function log(siteName, message) {
  const stamp = new Date().toLocaleString();
  console.log(`[${stamp}] [${siteName}] ${message}`);
}

function addEntryPageHistory(settings, page) {
  const normalizedPage = page.trim();
  if (normalizedPage === '') {
    return settings.defaultEntryPageHistory;
  }

  return [
    normalizedPage,
    ...settings.defaultEntryPageHistory.filter((entry) => entry !== normalizedPage),
  ].slice(0, 10);
}

function parseSettingsArgs(args) {
  const options = {};

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const next = () => {
      index += 1;
      if (index >= args.length) {
        throw new Error(`Missing value for ${arg}.`);
      }
      return args[index];
    };

    if (arg === '--default-entry-page' || arg === '--page') {
      options.defaultEntryPage = next();
    } else if (arg === '--refresh-every-seconds' || arg === '--refresh') {
      options.defaultRefreshEverySeconds = next();
    } else {
      throw new Error(`Unknown settings option: ${arg}`);
    }
  }

  return options;
}

function printSettings(settings) {
  console.log(JSON.stringify(settings, null, 2));
}

function runSettingsCommand(args) {
  const [command = 'show', ...rest] = args;
  const config = readConfig();

  if (command === 'show') {
    printSettings(config.settings);
    return;
  }

  if (command !== 'set') {
    throw new Error('Unknown settings command. Use "show" or "set".');
  }

  const options = parseSettingsArgs(rest);
  const nextSettings = { ...config.settings };

  if (Object.prototype.hasOwnProperty.call(options, 'defaultEntryPage')) {
    const page = options.defaultEntryPage.trim();
    nextSettings.defaultEntryPage = page;
    nextSettings.defaultEntryPageHistory = addEntryPageHistory(nextSettings, page);
  }

  if (Object.prototype.hasOwnProperty.call(options, 'defaultRefreshEverySeconds')) {
    const seconds = Number(options.defaultRefreshEverySeconds);
    if (!Number.isFinite(seconds) || seconds < 0) {
      throw new Error('Refresh time must be 0 or a positive number of seconds.');
    }
    nextSettings.defaultRefreshEverySeconds = seconds;
  }

  config.settings = normalizeSettings(nextSettings);
  writeConfig(config);
  printSettings(config.settings);
}

async function refreshPage(page, siteName, reason) {
  try {
    log(siteName, `Refreshing (${reason})`);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    log(siteName, 'Refresh finished');
  } catch (error) {
    log(siteName, `Refresh failed: ${error.message}`);
  }
}

function scheduleIntervalRefresh(page, site) {
  const seconds = Number(site.refreshEverySeconds || 0);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }

  log(site.name, `Refresh interval: every ${seconds} second(s)`);
  return setInterval(() => {
    refreshPage(page, site.name, `${seconds}s interval`);
  }, seconds * ONE_SECOND);
}

function scheduleFixedTimeRefresh(page, site) {
  const timers = [];
  const times = Array.isArray(site.refreshAt) ? site.refreshAt : [];

  for (const timeText of times) {
    const scheduleNext = () => {
      const delaySeconds = secondsUntil(timeText);
      log(site.name, `Next fixed refresh at ${timeText}, in ${delaySeconds} second(s)`);

      const timer = setTimeout(async () => {
        await refreshPage(page, site.name, `fixed time ${timeText}`);
        scheduleNext();
      }, delaySeconds * ONE_SECOND);

      timers.push(timer);
    };

    scheduleNext();
  }

  return timers;
}

function toRunnableSites(sites, settings) {
  const runnableSites = sites
    .filter((site) => site.enabled !== false)
    .map((site, index) => ({
      name: site.name || `site-${index + 1}`,
      url: normalizeUrl(site.url || settings.defaultEntryPage),
      refreshEverySeconds:
        site.refreshEverySeconds === undefined
          ? settings.defaultRefreshEverySeconds
          : site.refreshEverySeconds,
      refreshAt: site.refreshAt,
    }));

  if (runnableSites.length === 0 && settings.defaultEntryPage) {
    runnableSites.push({
      name: 'Default entry page',
      url: normalizeUrl(settings.defaultEntryPage),
      refreshEverySeconds: settings.defaultRefreshEverySeconds,
      refreshAt: [],
    });
  }

  return runnableSites;
}

async function main() {
  const { chromium } = require('playwright');
  const config = readConfig();
  const sites = toRunnableSites(config.sites, config.settings);

  if (sites.length === 0) {
    console.log('No enabled sites or default entry page found in config/sites.json.');
    return;
  }

  const browserConfig = config.browser || {};
  const browser = await chromium.launch({
    headless: browserConfig.headless === true,
    slowMo: Number(browserConfig.slowMo || 0),
  });

  const context = await browser.newContext();
  const timers = [];

  process.on('SIGINT', async () => {
    console.log('\nStopping refreshWeb...');
    for (const timer of timers.flat()) {
      clearTimeout(timer);
      clearInterval(timer);
    }
    await browser.close();
    process.exit(0);
  });

  for (const site of sites) {
    const page = await context.newPage();
    log(site.name, `Opening ${site.url}`);

    try {
      await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      log(site.name, 'Opened');
    } catch (error) {
      log(site.name, `Open failed: ${error.message}`);
    }

    const intervalTimer = scheduleIntervalRefresh(page, site);
    if (intervalTimer) {
      timers.push(intervalTimer);
    }

    timers.push(scheduleFixedTimeRefresh(page, site));
  }

  console.log('refreshWeb is running. Press Ctrl+C to stop.');
}

const [command, ...args] = process.argv.slice(2);
const runner = command === 'settings' ? () => runSettingsCommand(args) : main;

Promise.resolve(runner()).catch((error) => {
  console.error(error);
  process.exit(1);
});
