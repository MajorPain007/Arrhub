import { advancedOf, saveAdvanced } from './advanced.ts';

export const advanced = $state({ on: advancedOf(localStorage) });

export function setAdvanced(on: boolean) {
  advanced.on = on;
  saveAdvanced(localStorage, on);
}
