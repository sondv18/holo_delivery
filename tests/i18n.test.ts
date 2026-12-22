// SPDX-License-Identifier: GPL-3.0-or-later
// Mọi câu t('...') trong giao diện phải có bản tiếng Anh.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from '../packages/shared/src/i18n/en.ts';

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : /\.tsx?$/.test(d.name) ? [p] : [];
  });
}

const unescape = (s: string) => s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));

describe('i18n', () => {
  it('has an English translation for every t() string in the web app', () => {
    const missing = new Set<string>();
    for (const f of files(path.resolve(__dirname, '../apps/web/src'))) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) {
        const key = unescape(m[1]!);
        if (!(key in EN)) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('has an English translation for every label map shown through t(LABELS[x])', () => {
    // Nhãn trạng thái, vai trò, ưu tiên… hiện qua t(BIẾN) nên kiểm tra tĩnh ở trên không thấy.
    const missing = new Set<string>();
    const dirs = ['../apps/web/src', '../packages/shared/src'].map((d) => path.resolve(__dirname, d));
    for (const f of dirs.flatMap(files)) {
      if (/[\\/](i18n|onboarding)[\\/]/.test(f)) continue;
      const src = fs.readFileSync(f, 'utf8');
      const blocks = [...src.matchAll(/const [A-Z_]*(?:LABELS|COLS)\b[^=]*=\s*(\{[^\n]*\}|\{[\s\S]*?\n\}|\[[\s\S]*?\n\])/g)].map((m) => m[1]!);
      for (const b of blocks)
        for (const m of b.matchAll(/:\s*'((?:[^'\\]|\\.)*)'/g)) {
          const v = unescape(m[1]!);
          if (/[a-zà-ỹđ]/i.test(v) && /[\sà-ỹđ]/i.test(v) && !(v in EN)) missing.add(v);
        }
    }
    expect([...missing]).toEqual([]);
  });
});
