import { describe, expect, it } from 'vitest';
import { mapsUrl, splitStop, stopText } from './routeStops';

describe('route stops', () => {
  it('links only marked destinations and leaves everything else plain', () => {
    const parts = splitStop('Walk along {{Maple Street}} to {{Example Bakery}} for bread');
    expect(parts.filter((p) => p.query).map((p) => p.text)).toEqual(['Maple Street', 'Example Bakery']);
    expect(parts.map((p) => p.text).join('')).toBe('Walk along Maple Street to Example Bakery for bread');
  });
  it('leaves a stop with no marker completely plain', () => {
    expect(splitStop('Sketch your favourite view')).toEqual([{ text: 'Sketch your favourite view' }]);
  });
  it('supports a different search phrase than the shown text', () => {
    expect(splitStop('Visit {{Gallery|Example Gallery}}')[1]).toEqual({ text: 'Gallery', query: 'Example Gallery' });
  });
  it('removes the markers for plain text', () => { expect(stopText('Go to {{Corner Market}}.')).toBe('Go to Corner Market.'); });
  it('builds a maps search that includes the area and escapes it', () => {
    const u = mapsUrl('Example Café', 'Sampleville • Old Quarter');
    expect(u).toBe('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Example Café, Sampleville, Old Quarter'));
  });
});
