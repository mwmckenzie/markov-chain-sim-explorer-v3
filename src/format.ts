const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const fine = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });

/** 37,768 or 0.0538 */
export const full = (v: number) => (Number.isInteger(v) || Math.abs(v) >= 100 ? whole : fine).format(v);
/** 37.8K */
export const short = (v: number) => (Math.abs(v) >= 1000 ? compact.format(v) : full(v));
