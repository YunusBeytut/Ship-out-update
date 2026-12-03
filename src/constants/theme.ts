import type { Dir, ShipLen } from '@/game/types';

export const colors = {
  bg: '#0B3C5D',
  cellA: '#1B6A9C',
  cellB: '#1F75AB',
  rock: '#5B6770',
  text: '#FFFFFF',
  textDark: '#1A2B38',
  accent: '#1D8FE1',
  accentDim: '#2A5E80',
  heart: '#FF5A6E',
  heartEmpty: '#2D5A78',
  hint: '#FFD54A',
  overlay: 'rgba(5, 20, 33, 0.85)',
};

export const SHIP_COLORS: Record<ShipLen, string> = {
  2: '#F4A261',
  3: '#E9C46A',
  4: '#E76F51',
};

export const ARROWS: Record<Dir, string> = { N: '▲', E: '▶', S: '▼', W: '◀' };
