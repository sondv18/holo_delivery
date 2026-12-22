// SPDX-License-Identifier: GPL-3.0-or-later
// Không còn số phiên bản 0.2.x của khuôn gốc: manifest launcher theo package.json (build.ps1 ghi lại lúc build), ví dụ ghim phiên bản trong .env.example.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const pkg = JSON.parse(read('package.json')) as { version: string };
const majorMinor = pkg.version.split('.').slice(0, 2).join('.');

describe('số phiên bản sót từ khuôn', () => {
  it('manifest launcher cùng dòng phiên bản với package.json', () => {
    const v = /<assemblyIdentity version="([\d.]+)" name="DeliveryHoloAI\.Launcher"/.exec(read('launcher/app.manifest'))?.[1];
    expect(v?.startsWith(majorMinor + '.')).toBe(true);
    expect(v).not.toMatch(/^0\.2\./);
  });
  it('build.ps1 ghi số phiên bản package.json vào manifest lúc build', () => {
    const ps = read('launcher/build.ps1');
    expect(ps).toMatch(/-replace '\(<assemblyIdentity version="\)/);
    expect(ps).toContain('/win32manifest:$manifest');
  });
  it('.env.example không còn ví dụ 0.2 / 0.2.1', () => {
    const env = read('deploy/.env.example');
    expect(env).not.toMatch(/\b0\.2(\.\d+)?\b/);
    expect(env).toContain(`vd. ${majorMinor}`);
  });
});
