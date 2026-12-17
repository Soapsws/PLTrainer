/** Stored map geometry and both simulation profiles use trainer world units. */
export const clientCoordinatesPerWorldUnit = 50;
export const referenceServerCoordinatesPerWorldUnit = 5;
export const arenaDotPitchWorldUnits = 32 * .65 / clientCoordinatesPerWorldUnit;

const dimensionFormat = new Intl.NumberFormat('en-US',{maximumFractionDigits:4});

export function formatArenaDimensions({width,height}:{width:number;height:number}) {
  return `${dimensionFormat.format(width)} × ${dimensionFormat.format(height)}`;
}
