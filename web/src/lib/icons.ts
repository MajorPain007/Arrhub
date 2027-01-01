import { faCheck, faDownload, faFilm, faGears, faMagnifyingGlass, faPlus, faRightFromBracket, faTrashCan, faTv, faWrench, faXmark } from '@fortawesome/free-solid-svg-icons';

export const icons = {
  sonarr: faTv,
  radarr: faFilm,
  prowlarr: faMagnifyingGlass,
  sabnzbd: faDownload,
  settings: faGears,
  logout: faRightFromBracket,
  plus: faPlus,
  edit: faWrench,
  trash: faTrashCan,
  close: faXmark,
  check: faCheck,
};

export type IconName = keyof typeof icons;
