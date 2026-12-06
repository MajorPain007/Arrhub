export type FieldInfo = { label: string; help?: string; warn?: string; unit?: string; advanced: boolean; group: string };

type Entry = { key: string; label: string; group: string; help?: string; warn?: string; unit?: string; advanced?: boolean; only?: string };

const e = (group: string, key: string, label: string, more: Partial<Entry> = {}): Entry => ({ key, label, group, ...more });
const adv = { advanced: true };

const mediamanagement: Entry[] = [
  e('Folders', 'createEmptySeriesFolders', 'Create Empty Series Folders', { ...adv, only: 'sonarr', help: 'Create missing series folders during disk scan' }),
  e('Folders', 'createEmptyMovieFolders', 'Create empty movie folders', { ...adv, only: 'radarr', help: 'Create missing movie folders during disk scan' }),
  e('Folders', 'deleteEmptyFolders', 'Delete Empty Folders', { ...adv, only: 'sonarr', help: 'Delete empty series and season folders during disk scan and when episode files are deleted' }),
  e('Folders', 'deleteEmptyFolders', 'Delete empty folders', { ...adv, only: 'radarr', help: 'Delete empty movie folders during disk scan and when movie files are deleted' }),
  e('Importing', 'episodeTitleRequired', 'Episode Title Required', { ...adv, only: 'sonarr', help: 'Prevent importing for up to 48 hours if the episode title is in the naming format and the episode title is TBA' }),
  e('Importing', 'skipFreeSpaceCheckWhenImporting', 'Skip Free Space Check', { ...adv, help: 'Use when {App} is unable to detect free space of your root folder' }),
  e('Importing', 'minimumFreeSpaceWhenImporting', 'Minimum Free Space', { ...adv, unit: 'MB', help: 'Prevent import if it would leave less than this amount of disk space available' }),
  e('Importing', 'copyUsingHardlinks', 'Use Hardlinks instead of Copy', { ...adv, help: 'Hardlinks allow {App} to import seeding torrents to the {series} folder without taking extra disk space or copying the entire contents of the file. Hardlinks will only work if the source and destination are on the same volume. Occasionally, file locks may prevent renaming files that are being seeded. You may temporarily disable seeding and use {App}\'s rename function as a work around.' }),
  e('Importing', 'useScriptImport', 'Import Using Script', { ...adv, help: 'Copy files for importing using a script (ex. for transcoding)' }),
  e('Importing', 'scriptImportPath', 'Import Script Path', { ...adv, help: 'The path to the script to use for importing' }),
  e('Importing', 'importExtraFiles', 'Import Extra Files', { ...adv, help: 'Import matching extra files (subtitles, nfo, etc) after importing {a_file}' }),
  e('Importing', 'extraFileExtensions', 'Extra File Extensions', { ...adv, help: "Comma separated list of extra files to import (.nfo will be imported as .nfo-orig). Examples: '.sub, .nfo' or 'sub,nfo'" }),
  e('File Management', 'autoUnmonitorPreviouslyDownloadedEpisodes', 'Unmonitor Deleted Episodes', { only: 'sonarr', help: 'Episodes deleted from disk are automatically unmonitored in Sonarr' }),
  e('File Management', 'autoUnmonitorPreviouslyDownloadedMovies', 'Unmonitor Deleted Movies', { only: 'radarr', help: 'Movies deleted from disk are automatically unmonitored in Radarr' }),
  e('File Management', 'downloadPropersAndRepacks', 'Propers and Repacks', { ...adv, help: "Whether or not to automatically upgrade to Propers/Repacks. Use 'Do not Prefer' to sort by custom format score over Propers/Repacks" }),
  e('File Management', 'enableMediaInfo', 'Analyse video files', { ...adv, only: 'sonarr', help: 'Extract video information such as resolution, runtime and codec information from files. This requires Sonarr to read parts of the file which may cause high disk or network activity during scans.' }),
  e('File Management', 'enableMediaInfo', 'Analyze video files', { ...adv, only: 'radarr', help: 'Extract video information such as resolution, runtime and codec information from files. This requires Radarr to read parts of the file which may cause high disk or network activity during scans.' }),
  e('File Management', 'rescanAfterRefresh', 'Rescan {Series} Folder after Refresh', { ...adv, help: "Rescan the {series} folder after refreshing the {series}. {App} will not automatically detect changes to files when not set to 'Always'" }),
  e('File Management', 'fileDate', 'Change File Date', { ...adv, help: 'Change file date on import/rescan' }),
  e('File Management', 'recycleBin', 'Recycling Bin', { ...adv, help: '{Files} will go here when deleted instead of being permanently deleted' }),
  e('File Management', 'recycleBinCleanupDays', 'Recycling Bin Cleanup', { ...adv, unit: 'days', help: 'Set to 0 to disable automatic cleanup. Files in the recycle bin older than the selected number of days will be cleaned up automatically' }),
  e('Permissions', 'setPermissionsLinux', 'Set Permissions', { ...adv, help: 'Should chmod be run when files are imported/renamed?', warn: "If you're unsure what these settings do, do not alter them." }),
  e('Permissions', 'chmodFolder', 'chmod Folder', { ...adv, help: "Octal, applied during import/rename to media folders and files (without execute bits). This only works if the user running {App} is the owner of the file. It's better to ensure the download client sets the permissions properly." }),
  e('Permissions', 'chownGroup', 'chown Group', { ...adv, help: "Group name or gid. Use gid for remote file systems. This only works if the user running {App} is the owner of the file. It's better to ensure the download client uses the same group as {App}." }),
];

const naming: Entry[] = [
  e('Episode Naming', 'renameEpisodes', 'Rename Episodes', { only: 'sonarr', help: 'Sonarr will use the existing file name if renaming is disabled' }),
  e('Movie Naming', 'renameMovies', 'Rename Movies', { only: 'radarr', help: 'Radarr will use the existing file name if renaming is disabled' }),
  e('*', 'replaceIllegalCharacters', 'Replace Illegal Characters', { help: 'Replace illegal characters. If unchecked, {App} will remove them instead' }),
  e('*', 'colonReplacementFormat', 'Colon Replacement', { help: 'Change how {App} handles colon replacement' }),
  e('*', 'customColonReplacementFormat', 'Custom Colon Replacement', { only: 'sonarr' }),
  e('*', 'standardEpisodeFormat', 'Standard Episode Format', { only: 'sonarr', help: "Single Episode: The.Series.Title's!.S01E01.1080p.WEBDL.x264-EVOLVE. Multi Episode: The.Series.Title's!.S01E01-E03.1080p.WEBDL.x264-EVOLVE" }),
  e('*', 'dailyEpisodeFormat', 'Daily Episode Format', { only: 'sonarr', help: "Example: The.Series.Title's!.2013.10.30.1080p.WEBDL.x264-EVOLVE" }),
  e('*', 'animeEpisodeFormat', 'Anime Episode Format', { only: 'sonarr', help: "Single Episode: [RlsGroup] The Series Title's! - 001 [1080P]. Multi Episode: [RlsGroup] The Series Title's! - 001 - 103 [1080p]" }),
  e('*', 'standardMovieFormat', 'Standard Movie Format', { only: 'radarr', help: 'Movie: The.Movie.Title.2010.1080p.BluRay.DTS.x264-EVOLVE' }),
  e('*', 'seriesFolderFormat', 'Series Folder Format', { only: 'sonarr', advanced: true, help: "Used when adding a new series or moving series via the series editor. Example: The Series Title's!" }),
  e('*', 'movieFolderFormat', 'Movie Folder Format', { only: 'radarr', advanced: true, help: 'Used when adding a new movie or moving movies via the movie editor. Example: The Movie - Title (2010). Tokens associated with movie file properties have been deprecated and will no longer be supported in future major versions.' }),
  e('*', 'seasonFolderFormat', 'Season Folder Format', { only: 'sonarr', help: 'Example: Season 1' }),
  e('*', 'specialsFolderFormat', 'Specials Folder Format', { only: 'sonarr', advanced: true, help: 'Example: Specials' }),
  e('*', 'multiEpisodeStyle', 'Multi Episode Style', { only: 'sonarr' }),
];

const ui: Entry[] = [
  e('Calendar', 'firstDayOfWeek', 'First Day of Week'),
  e('Calendar', 'calendarWeekColumnHeader', 'Week Column Header', { help: 'Shown above each column when week is the active view' }),
  e('Movies', 'movieRuntimeFormat', 'Runtime Format', { only: 'radarr' }),
  e('Dates', 'shortDateFormat', 'Short Date Format'),
  e('Dates', 'longDateFormat', 'Long Date Format'),
  e('Dates', 'timeFormat', 'Time Format'),
  e('Dates', 'showRelativeDates', 'Show Relative Dates', { help: 'Show relative (Today/Yesterday/etc) or absolute dates' }),
  e('Style', 'theme', 'Theme', { help: "Change Application UI Theme, 'Auto' Theme will use your OS Theme to set Light or Dark mode. Inspired by Theme.Park" }),
  e('Style', 'enableColorImpairedMode', 'Enable Color-Impaired Mode', { help: 'Altered style to allow color-impaired users to better distinguish color coded information' }),
  e('Language', 'movieInfoLanguage', 'Movie Info Language', { only: 'radarr', help: 'Language that Radarr will use for Movie Information in UI. Browser Reload Required' }),
  e('Language', 'uiLanguage', 'UI Language', { help: 'Language that {App} will use for UI. Browser Reload Required' }),
];

const restart = 'Requires restart to take effect';

const host: Entry[] = [
  e('Host', 'bindAddress', 'Bind Address', { ...adv, help: `Valid IP address, localhost or '*' for all interfaces. ${restart}` }),
  e('Host', 'port', 'Port Number', { help: restart }),
  e('Host', 'urlBase', 'URL Base', { help: `For reverse proxy support, default is empty. ${restart}` }),
  e('Host', 'allowedHosts', 'Allowed Hosts', { help: `Comma separated list of hostnames and IP addresses that {App} should be accessible as. Leave empty to allow all hosts. ${restart}` }),
  e('Host', 'instanceName', 'Instance Name', { ...adv, help: `Instance name in tab and for Syslog app name. ${restart}` }),
  e('Host', 'applicationUrl', 'Application URL', { ...adv, help: "This application's external URL including http(s)://, port and URL base" }),
  e('Host', 'enableSsl', 'Enable SSL', { ...adv, help: 'Requires restart running as administrator to take effect' }),
  e('Host', 'sslPort', 'SSL Port Number', { ...adv, help: restart }),
  e('Host', 'sslCertPath', 'SSL Cert Path', adv),
  e('Host', 'sslCertPassword', 'SSL Cert Password', adv),
  e('Host', 'sslKeyPath', 'SSL Key Path', adv),
  e('Security', 'authenticationMethod', 'Authentication', { help: 'Require Username and Password to access {App}' }),
  e('Security', 'authenticationRequired', 'Authentication Required', { help: 'Change which requests authentication is required for. Do not change unless you understand the risks.' }),
  e('Security', 'username', 'Username'),
  e('Security', 'password', 'Password'),
  e('Security', 'passwordConfirmation', 'Password Confirmation'),
  e('Security', 'apiKey', 'API Key', { help: restart }),
  e('Security', 'certificateValidation', 'Certificate Validation', { help: 'Change how strict HTTPS certification validation is. Do not change unless you understand the risks.' }),
  e('Security', 'trustedNetworks', 'Trusted Networks', { help: `Comma separated list of IP addresses or networks in CIDR notation that trusted reverse proxies are on. Only add proxies that are properly configured to send the correct headers. ${restart}` }),
  e('Security', 'trustCgnatIpAddresses', 'Trust CGNAT IP Addresses', adv),
  e('Proxy', 'proxyEnabled', 'Use Proxy'),
  e('Proxy', 'proxyType', 'Proxy Type'),
  e('Proxy', 'proxyHostname', 'Hostname'),
  e('Proxy', 'proxyPort', 'Port'),
  e('Proxy', 'proxyUsername', 'Username'),
  e('Proxy', 'proxyPassword', 'Password'),
  e('Proxy', 'proxyBypassFilter', 'Ignored Addresses', { help: "Use ',' as a separator, and '*.' as a wildcard for subdomains" }),
  e('Proxy', 'proxyBypassLocalAddresses', 'Bypass Proxy for Local Addresses'),
  e('Logging', 'logLevel', 'Log Level'),
  e('Logging', 'logSizeLimit', 'Log Size Limit', { ...adv, unit: 'MB', help: 'Maximum log file size in MB before archiving. Default is 1MB.' }),
  e('Analytics', 'analyticsEnabled', 'Send Anonymous Usage Data', { help: `Send anonymous usage and error information to {App}'s servers. This includes information on your browser, which {App} WebUI pages you use, error reporting as well as OS and runtime version. We will use this information to prioritize features and bug fixes. ${restart}` }),
  e('Updates', 'branch', 'Branch', { ...adv, help: 'Branch used by external update mechanism' }),
  e('Updates', 'updateAutomatically', 'Automatic', { ...adv, help: 'Automatically download and install updates. You will still be able to install from System: Updates. Automatic updates are not directly supported when using the Docker update mechanism. You will need to update the container image outside of {App} or use a script' }),
  e('Updates', 'updateMechanism', 'Mechanism', { ...adv, help: "Use {App}'s built-in updater or a script" }),
  e('Updates', 'updateScriptPath', 'Script Path', adv),
  e('Backups', 'backupFolder', 'Folder', { ...adv, help: "Relative paths will be under {App}'s AppData directory" }),
  e('Backups', 'backupInterval', 'Interval', { ...adv, unit: 'days', help: 'Interval between automatic backups' }),
  e('Backups', 'backupRetention', 'Retention', { ...adv, unit: 'days', help: 'Automatic backups older than the retention period will be cleaned up automatically' }),
];

const indexer: Entry[] = [
  e('Options', 'minimumAge', 'Minimum Age', { unit: 'minutes', help: 'Usenet only: Minimum age in minutes of NZBs before they are grabbed. Use this to give new releases time to propagate to your usenet provider.' }),
  e('Options', 'retention', 'Retention', { unit: 'days', help: 'Usenet only: Set to zero to set for unlimited retention' }),
  e('Options', 'maximumSize', 'Maximum Size', { unit: 'MB', help: 'Maximum size for a release to be grabbed in MB. Set to zero to set to unlimited' }),
  e('Options', 'preferIndexerFlags', 'Prefer Indexer Flags', { only: 'radarr', help: 'Prioritize releases with special flags' }),
  e('Options', 'availabilityDelay', 'Availability Delay', { only: 'radarr', unit: 'days', help: 'Amount of time before or after available date to search for Movie' }),
  e('Options', 'rssSyncInterval', 'RSS Sync Interval', { ...adv, unit: 'minutes', help: 'Interval in minutes. Set to zero to disable (this will stop all automatic release grabbing). This will apply to all indexers, please follow the rules set forth by them' }),
  e('Options', 'whitelistedHardcodedSubs', 'Whitelisted Subtitle Tags', { ...adv, only: 'radarr', help: 'Subtitle tags set here will not be considered hardcoded' }),
  e('Options', 'allowHardcodedSubs', 'Allow Hardcoded Subs', { ...adv, only: 'radarr', help: 'Detected hardcoded subs will be automatically downloaded' }),
];

const completed = 'Completed Download Handling';

const downloadclient: Entry[] = [
  e(completed, 'enableCompletedDownloadHandling', 'Enable', { ...adv, help: 'Automatically import completed downloads from download client' }),
  e(completed, 'checkForFinishedDownloadInterval', 'Check For Finished Downloads Interval', { ...adv, only: 'radarr', unit: 'minutes', help: 'How often to refresh monitored downloads from download clients, minimum 1 minute' }),
  e(completed, 'autoRedownloadFailed', 'Redownload Failed', { ...adv, only: 'sonarr', help: 'Automatically search for and attempt to download a different release' }),
  e(completed, 'autoRedownloadFailedFromInteractiveSearch', 'Redownload Failed from Interactive Search', { ...adv, only: 'sonarr', help: 'Automatically search for and attempt to download a different release when failed release was grabbed from interactive search' }),
  e('Failed Download Handling', 'autoRedownloadFailed', 'Redownload Failed', { ...adv, only: 'radarr', help: 'Automatically search for and attempt to download a different release' }),
  e('Failed Download Handling', 'autoRedownloadFailedFromInteractiveSearch', 'Redownload Failed from Interactive Search', { ...adv, only: 'radarr', help: 'Automatically search for and attempt to download a different release when failed release was grabbed from interactive search' }),
];

const importlist: Entry[] = [
  e('Options', 'listSyncLevel', 'Clean Library Level', { ...adv, help: '{Series_s} in library will be handled based on your selection if they fall off or do not appear on your list(s)' }),
  e('Options', 'listSyncTag', 'List Sync Tag', { ...adv, only: 'sonarr', help: 'This tag will be added when a series falls off or is no longer on your list(s)' }),
];

const tables: Record<string, Entry[]> = { mediamanagement, naming, ui, host, indexer, downloadclient, importlist };

const words = (type: string): Record<string, string> =>
  type === 'radarr'
    ? { App: 'Radarr', series: 'movie', Series: 'Movie', Series_s: 'Movies', a_file: 'a movie file', Files: 'Movie files' }
    : { App: 'Sonarr', series: 'series', Series: 'Series', Series_s: 'Series', a_file: 'an episode file', Files: 'Files' };

const fill = (text: string | undefined, type: string): string | undefined => text?.replace(/\{(\w+)\}/g, (m, k: string) => words(type)[k] ?? m);

const indexOf = (path: string, key: string, type: string): number => tables[path]?.findIndex((x) => x.key === key && (!x.only || x.only === type)) ?? -1;

const namingGroup = (type: string) => (type === 'radarr' ? 'Movie Naming' : 'Episode Naming');

export function infoFor(path: string, key: string, type: string): FieldInfo | undefined {
  const x = tables[path]?.[indexOf(path, key, type)];
  if (!x) return undefined;
  return { label: fill(x.label, type)!, help: fill(x.help, type), warn: fill(x.warn, type), unit: x.unit, advanced: x.advanced === true, group: x.group === '*' ? namingGroup(type) : x.group };
}

export const rankOf = (path: string, key: string, type: string): number => {
  const i = indexOf(path, key, type);
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
};
