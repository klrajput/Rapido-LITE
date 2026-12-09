/** Data-URI icons so Google Maps needs no external marker images. */
const svg = (body, size = 34) =>
  `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 34 34">${body}</svg>`
  )}`;

const BIKE = `<path d="M8 23a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm18 0a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM8 23l5-11h7l4 11M13 12h8" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Captain / vehicle marker: yellow disc with a bike glyph. */
export const vehicleIcon = (color = '#FFD400', size = 34) =>
  svg(
    `<circle cx="17" cy="17" r="16" fill="${color}" stroke="#111" stroke-width="2"/>${BIKE.replace(/34/g, '34')}`,
    size
  );

/** Pickup (green) / drop (red) pin dot. */
export const dotIcon = (color = '#111', size = 20) =>
  svg(
    `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 4}" fill="${color}" stroke="#fff" stroke-width="3"/>`,
    size
  );

export default { vehicleIcon, dotIcon };
