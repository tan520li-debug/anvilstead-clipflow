import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { LibraryShotNote } from './LibraryShotNote';

const shot = {
  id: 'shot-000004',
  source: 'street.mp4',
  tStart: 8.533,
  tEnd: 12.8,
  description: '蓝色冷光下地铁疾驰而过',
};

describe('LibraryShotNote', () => {
  it('shows the id, the in and out points, and one description line', () => {
    const html = renderToStaticMarkup(createElement(LibraryShotNote, { shot }));
    expect(html).toContain('shot-000004');
    expect(html).toContain('8.53–12.80');
    expect(html).toContain('蓝色冷光下地铁疾驰而过');
    expect(html).toContain('data-library-shot="shot-000004"');
  });

  it('renders nothing when the clip has no reference', () => {
    expect(renderToStaticMarkup(createElement(LibraryShotNote))).toBe('');
    expect(renderToStaticMarkup(createElement(LibraryShotNote, { shot: undefined }))).toBe('');
  });
});
