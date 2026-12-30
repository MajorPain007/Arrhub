import { has, t, type Key } from './i18n.ts';
import { typeLabels } from './instances.ts';

export type FieldInfo = { label: string; help?: string; more?: string; warn?: string; note?: string; unit?: string; link?: string; advanced: boolean; group: string };

type Entry = { key: string; group: string; unit?: string; advanced?: boolean; only?: string; note?: 'restart' | 'reload' };

const e = (group: string, key: string, more: Partial<Entry> = {}): Entry => ({ key, group, ...more });
const adv = { advanced: true };

const mediamanagement: Entry[] = [
  e('folders', 'createEmptySeriesFolders', { ...adv, only: 'sonarr' }),
  e('folders', 'createEmptyMovieFolders', { ...adv, only: 'radarr' }),
  e('folders', 'deleteEmptyFolders', adv),
  e('importing', 'episodeTitleRequired', { ...adv, only: 'sonarr' }),
  e('importing', 'skipFreeSpaceCheckWhenImporting', adv),
  e('importing', 'minimumFreeSpaceWhenImporting', { ...adv, unit: 'mb' }),
  e('importing', 'copyUsingHardlinks', adv),
  e('importing', 'useScriptImport', adv),
  e('importing', 'scriptImportPath', adv),
  e('importing', 'importExtraFiles', adv),
  e('importing', 'extraFileExtensions', adv),
  e('files', 'autoUnmonitorPreviouslyDownloadedEpisodes', { only: 'sonarr' }),
  e('files', 'autoUnmonitorPreviouslyDownloadedMovies', { only: 'radarr' }),
  e('files', 'downloadPropersAndRepacks', adv),
  e('files', 'enableMediaInfo', adv),
  e('files', 'rescanAfterRefresh', adv),
  e('files', 'fileDate', adv),
  e('files', 'recycleBin', adv),
  e('files', 'recycleBinCleanupDays', { ...adv, unit: 'days' }),
  e('permissions', 'setPermissionsLinux', adv),
  e('permissions', 'chmodFolder', adv),
  e('permissions', 'chownGroup', adv),
];

const naming: Entry[] = [
  e('naming', 'renameEpisodes', { only: 'sonarr' }),
  e('naming', 'renameMovies', { only: 'radarr' }),
  e('naming', 'replaceIllegalCharacters'),
  e('naming', 'colonReplacementFormat'),
  e('naming', 'customColonReplacementFormat', { only: 'sonarr' }),
  e('naming', 'standardEpisodeFormat', { only: 'sonarr' }),
  e('naming', 'dailyEpisodeFormat', { only: 'sonarr' }),
  e('naming', 'animeEpisodeFormat', { only: 'sonarr' }),
  e('naming', 'standardMovieFormat', { only: 'radarr' }),
  e('naming', 'seriesFolderFormat', { only: 'sonarr', advanced: true }),
  e('naming', 'movieFolderFormat', { only: 'radarr', advanced: true }),
  e('naming', 'seasonFolderFormat', { only: 'sonarr' }),
  e('naming', 'specialsFolderFormat', { only: 'sonarr', advanced: true }),
  e('naming', 'multiEpisodeStyle', { only: 'sonarr' }),
];

const ui: Entry[] = [
  e('calendar', 'firstDayOfWeek'),
  e('calendar', 'calendarWeekColumnHeader'),
  e('movies', 'movieRuntimeFormat', { only: 'radarr' }),
  e('dates', 'shortDateFormat'),
  e('dates', 'longDateFormat'),
  e('dates', 'timeFormat'),
  e('dates', 'showRelativeDates'),
  e('style', 'theme'),
  e('style', 'enableColorImpairedMode'),
  e('language', 'movieInfoLanguage', { only: 'radarr', note: 'reload' }),
];

const host: Entry[] = [
  e('host', 'bindAddress', { ...adv, note: 'restart' }),
  e('host', 'port', { note: 'restart' }),
  e('host', 'urlBase', { note: 'restart' }),
  e('host', 'allowedHosts', { note: 'restart' }),
  e('host', 'instanceName', { ...adv, note: 'restart' }),
  e('host', 'applicationUrl', adv),
  e('host', 'launchBrowser', adv),
  e('host', 'enableSsl', { ...adv, note: 'restart' }),
  e('host', 'sslPort', { ...adv, note: 'restart' }),
  e('host', 'sslCertPath', { ...adv, note: 'restart' }),
  e('host', 'sslCertPassword', { ...adv, note: 'restart' }),
  e('host', 'sslKeyPath', { ...adv, note: 'restart' }),
  e('security', 'authenticationMethod'),
  e('security', 'oidcAuthority'),
  e('security', 'oidcClientId'),
  e('security', 'oidcClientSecret'),
  e('security', 'oidcUserIdentifier'),
  e('security', 'oidcScopes'),
  e('security', 'authenticationRequired'),
  e('security', 'username'),
  e('security', 'password'),
  e('security', 'passwordConfirmation'),
  e('security', 'apiKey', { note: 'restart' }),
  e('security', 'certificateValidation'),
  e('security', 'trustedNetworks'),
  e('security', 'trustCgnatIpAddresses', adv),
  e('proxy', 'proxyEnabled'),
  e('proxy', 'proxyType'),
  e('proxy', 'proxyHostname'),
  e('proxy', 'proxyPort'),
  e('proxy', 'proxyUsername'),
  e('proxy', 'proxyPassword'),
  e('proxy', 'proxyBypassFilter'),
  e('proxy', 'proxyBypassLocalAddresses'),
  e('logging', 'logLevel'),
  e('logging', 'logSizeLimit', { ...adv, unit: 'mb' }),
  e('logging', 'consoleLogLevel', adv),
  e('analytics', 'analyticsEnabled', { note: 'restart' }),
  e('updates', 'branch', adv),
  e('updates', 'updateAutomatically', adv),
  e('updates', 'updateMechanism', adv),
  e('updates', 'updateScriptPath', adv),
  e('backups', 'backupFolder', adv),
  e('backups', 'backupInterval', { ...adv, unit: 'days' }),
  e('backups', 'backupRetention', { ...adv, unit: 'days' }),
  e('history', 'historyCleanupDays', { ...adv, unit: 'days' }),
];

const indexer: Entry[] = [
  e('options', 'minimumAge', { unit: 'minutes' }),
  e('options', 'retention', { unit: 'days' }),
  e('options', 'maximumSize', { unit: 'mb' }),
  e('options', 'preferIndexerFlags', { only: 'radarr' }),
  e('options', 'availabilityDelay', { only: 'radarr', unit: 'days' }),
  e('options', 'rssSyncInterval', { ...adv, unit: 'minutes' }),
  e('options', 'whitelistedHardcodedSubs', { ...adv, only: 'radarr' }),
  e('options', 'allowHardcodedSubs', { ...adv, only: 'radarr' }),
];

const downloadclient: Entry[] = [
  e('completed', 'enableCompletedDownloadHandling', adv),
  e('completed', 'checkForFinishedDownloadInterval', { ...adv, only: 'radarr', unit: 'minutes' }),
  e('completed', 'autoRedownloadFailed', { ...adv, only: 'sonarr' }),
  e('completed', 'autoRedownloadFailedFromInteractiveSearch', { ...adv, only: 'sonarr' }),
  e('failed', 'autoRedownloadFailed', { ...adv, only: 'radarr' }),
  e('failed', 'autoRedownloadFailedFromInteractiveSearch', { ...adv, only: 'radarr' }),
];

const importlist: Entry[] = [
  e('options', 'listSyncLevel', adv),
  e('options', 'listSyncTag', { ...adv, only: 'sonarr' }),
];

const metadata: Entry[] = [e('options', 'certificationCountry')];

const wiki: Record<string, string> = {
  allowedHosts: 'settings#host',
  trustedNetworks: 'settings#security',
  authenticationMethod: 'faq#forced-authentication',
  branch: 'settings#updates',
  updateMechanism: 'settings#updates',
  preferIndexerFlags: 'settings#indexer-flags',
  'rssSyncInterval.sonarr': 'faq#how-does-sonarr-find-episodes',
  'rssSyncInterval.radarr': 'faq#how-does-radarr-work',
};

const tables: Record<string, Entry[]> = { metadata, mediamanagement, naming, ui, host, indexer, downloadclient, importlist };

const indexOf = (path: string, key: string, type: string): number => tables[path]?.findIndex((x) => x.key === key && (!x.only || x.only === type)) ?? -1;

function say(base: string, type: string): string | undefined {
  const key = [`${base}.${type}`, base].find(has);
  return key && t(key as Key, { App: typeLabels[type], appName: typeLabels[type] });
}

export function infoFor(path: string, key: string, type: string): FieldInfo | undefined {
  const x = tables[path]?.[indexOf(path, key, type)];
  if (!x) return undefined;
  const text = `fi.${x.key}`;
  const page = wiki[x.key] ?? wiki[`${x.key}.${type}`];
  return { label: say(text, type)!, help: say(`${text}.help`, type), more: say(`${text}.more`, type), warn: say(`${text}.warn`, type), note: x.note && t(`fi.${x.note}`), unit: x.unit && say(`fi.unit.${x.unit}`, type), link: page && `https://wiki.servarr.com/${type}/${page}`, advanced: x.advanced === true, group: say(`fi.group.${x.group}`, type)! };
}

export const rankOf = (path: string, key: string, type: string): number => {
  const i = indexOf(path, key, type);
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
};
