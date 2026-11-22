export type CloseDecision = 'stay' | 'ask' | 'close';

export const closeDecision = (busy: boolean, dirty: boolean): CloseDecision => (busy ? 'stay' : dirty ? 'ask' : 'close');

type Box = { left: number; top: number; right: number; bottom: number };

export const isOutside = (box: Box, x: number, y: number): boolean => x < box.left || x > box.right || y < box.top || y > box.bottom;
