const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export const addedDate = (iso: string): string => (iso ? dateOnly.format(new Date(iso)) : '');
