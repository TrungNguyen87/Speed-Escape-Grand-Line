export const styles = {
  hair: ['Classic', 'Curls', 'Spikes'],
  color: ['Original', 'Copper', 'Indigo', 'Honey', 'Mint'],
  eyes: ['Brown', 'Ocean', 'Jade', 'Violet'],
  nose: ['Button', 'Round', 'Pointed'],
  mouth: ['Grin', 'Smile', 'Surprised'],
};
export type Look = Record<keyof typeof styles, number>;
export const original: Look = { hair: 0, color: 0, eyes: 0, nose: 0, mouth: 0 };
export function hairColor(look: Look, base: string) {
  return [base, '#c64221', '#5241a0', '#efac33', '#188d77'][look.color] ?? base;
}
