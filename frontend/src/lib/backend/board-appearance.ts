import { boardAppearanceColours, boardStyles, defaultBoardAppearance, type BoardAppearance } from './contract.ts';

const fields = Object.keys(defaultBoardAppearance);
const colours = fields.filter((key) => !Object.hasOwn(boardStyles, key));

export function validBoardAppearance(value: unknown): value is BoardAppearance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    Object.keys(v).length === fields.length &&
    Object.entries(boardStyles).every(([key, styles]) => {
      const id = v[key];
      return typeof id === 'number' && Object.hasOwn(styles, id);
    }) &&
    colours.every((key) => boardAppearanceColours.some(([, colour]) => colour === v[key])) &&
    !(v.hooks === 2 && v.fender === 1)
  );
}
