/**
 * AC-UX-5 (en + es keys present, approved copy incl. the Ask Cadenza label) and AC-UX-1
 * (Navigation.tsx gains no item; the header is the only entry point).
 */
import fs from 'fs';
import path from 'path';
import enMessages from '../../../../messages/en.json';
import esMessages from '../../../../messages/es.json';

type Messages = Record<string, string>;
const en = enMessages as unknown as Messages;
const es = esMessages as unknown as Messages;

const REQUIRED = [
  'opsAgent_button',
  'opsAgent_buttonAria',
  'opsAgent_shortcutHint',
  'opsAgent_title',
  'opsAgent_close',
  'opsAgent_emptyTitle',
  'opsAgent_emptyBody',
  'opsAgent_placeholder',
  'opsAgent_send',
  'opsAgent_loading',
  'opsAgent_error',
  'opsAgent_capReached',
  'opsAgent_disabled',
  'opsAgent_forbidden',
  'opsAgent_signedOut',
];

const opsKeys = (messages: Messages) =>
  Object.keys(messages).filter((key) => key.startsWith('opsAgent_'));

describe('ops-agent copy (AC-UX-5)', () => {
  it('has every required key, non-empty, in both locales', () => {
    for (const messages of [en, es]) {
      for (const key of REQUIRED) {
        expect(typeof messages[key]).toBe('string');
        expect(messages[key].trim()).not.toBe('');
      }
    }
  });

  it('has the same opsAgent_* keys in en and es', () => {
    expect(opsKeys(en).sort()).toEqual(opsKeys(es).sort());
    expect(opsKeys(en).sort()).toEqual([...REQUIRED].sort());
  });

  it('uses the approved Cadenza button label with ⌘K kept', () => {
    expect(en.opsAgent_button).toBe('Ask Cadenza');
    expect(es.opsAgent_button).toBe('Preguntar a Cadenza');
    expect(en.opsAgent_shortcutHint).toBe('⌘K');
    expect(es.opsAgent_shortcutHint).toBe('⌘K');
    expect(en.opsAgent_buttonAria).toBe('Open the Cadenza assistant (Control or Command K)');
    expect(es.opsAgent_buttonAria).toBe('Abrir el asistente de Cadenza (Control o Comando K)');
    expect(en.opsAgent_button).not.toMatch(/operations/i);
    expect(es.opsAgent_button).not.toMatch(/operaciones/i);
  });

  it('keeps the approved Operations assistant copy for the sheet, as specified', () => {
    expect(en.opsAgent_title).toBe('Operations assistant');
    expect(es.opsAgent_title).toBe('Asistente de operaciones');
    expect(en.opsAgent_send).toBe('Send');
    expect(es.opsAgent_send).toBe('Enviar');
    expect(en.opsAgent_error).toMatch(/Nothing in your data was changed/);
    expect(es.opsAgent_error).toMatch(/No se cambió nada/);
  });
});

describe('navigation placement (AC-UX-1)', () => {
  const src = (file: string) => fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');

  it('Navigation.tsx has no ops-agent item', () => {
    const navigation = src('Navigation.tsx');
    expect(navigation).not.toMatch(/ops-agent|opsAgent|Ask Cadenza|assistant/i);
  });

  it('the header (Navbar) is the entry point', () => {
    expect(src('Navbar.tsx')).toMatch(/OpsAgentLauncher/);
  });

  it('there is no /ops-agent page route', () => {
    const appDir = path.join(__dirname, '..', '..', '..', 'app');
    const pageDirs: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(dir, entry.name));
        else if (/^page\.(t|j)sx?$/.test(entry.name)) pageDirs.push(dir);
      }
    };
    walk(appDir);
    expect(
      pageDirs.map((dir) => path.relative(appDir, dir)).filter((rel) => rel.includes('ops-agent')),
    ).toEqual([]);
  });
});
