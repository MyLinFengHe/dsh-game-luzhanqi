// Server-side game registry (shared engine modules).
import { LUZHANQI } from '../src/luzhanqi.js';
import { XIANGQI } from '../src/xiangqi.js';
import { GOMOKU } from '../src/gomoku.js';

export const GAMES = {
  luzhanqi: LUZHANQI,
  xiangqi: XIANGQI,
  gomoku: GOMOKU,
};
export const DEFAULT_GAME = 'luzhanqi';
export const GAME_IDS = Object.keys(GAMES);
