// SPDX-License-Identifier: GPL-3.0-or-later
// Ngày đặt tên file nhật ký theo giờ máy (giờ Việt Nam), không theo UTC: trước 7:00 sáng không lệch về hôm qua.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { localDay } from '../apps/server/src/core/backup.ts';

describe('ngày của file nhật ký', () => {
  it('dùng ngày theo giờ máy', () => {
    expect(localDay(new Date(2026, 11, 20, 6, 30))).toBe('20261220');
  });
  it('0:15 sáng ngày đầu năm vẫn là ngày mới (UTC còn là năm cũ)', () => {
    expect(localDay(new Date(2026, 0, 1, 0, 15))).toBe('20260101');
  });
  it('main.ts đặt tên file nhật ký bằng localDay, không bằng toISOString', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../apps/server/src/main.ts'), 'utf8');
    expect(src).toContain('`server-${localDay()}.log`');
    expect(src).not.toMatch(/toISOString\(\)\.slice\(0, 10\)/);
  });
});
