/**
 * AC-13 / AC-UX-1: system status must not add a sidebar menu item.
 */
import fs from 'fs';
import path from 'path';
import enMessages from '../../../../messages/en.json';
import esMessages from '../../../../messages/es.json';

describe('system status navigation (AC-13)', () => {
  it('does not add maintenance/system-status labels to Navigation.tsx', () => {
    const navPath = path.join(__dirname, '../../Navigation.tsx');
    const source = fs.readFileSync(navPath, 'utf8');
    expect(source.toLowerCase()).not.toMatch(/system.?status|mantenimiento|maintenance/);
  });

  it('has errorBoundary and systemStatus copy in en/es', () => {
    for (const messages of [enMessages, esMessages]) {
      const eb = (messages as { errorBoundary: Record<string, string> }).errorBoundary;
      const ss = (messages as { systemStatus: Record<string, string> }).systemStatus;
      expect(eb.title.trim()).not.toBe('');
      expect(eb.retry.trim()).not.toBe('');
      expect(ss.dismiss.trim()).not.toBe('');
      expect(ss.severityCritical.trim()).not.toBe('');
    }
  });
});
