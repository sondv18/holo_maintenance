// SPDX-License-Identifier: GPL-3.0-or-later
// HOLO Maintenance là dịch vụ sửa chữa, bảo trì TẠI NHÀ KHÁCH, dựng từ khuôn tiệm sửa máy (HOLO Repair) và tiệm tóc (HOLO Salon).
// Không được còn chữ của hai ngành cũ trong bản dịch, giao diện, tour hướng dẫn, dữ liệu mẫu và tài liệu phát hành.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from '../packages/shared/src/i18n/en.ts';
import ONB_EN from '../apps/web/src/onboarding/i18n.en.ts';

const SALON = /\b(barbers?|salons?|haircuts?|hair|stylists?|rotation|walk-ins?|tips?|voided?)\b/i;
/** Chữ của tiệm sửa máy mang máy tới tiệm (điện thoại, laptop): nhận máy, trả máy, IMEI, mật khẩu máy, linh kiện. */
const REPAIR_EN = /\b(IMEI|repair shop|handsets?|phones? repair|hand[- ]?back|passcodes?|screen lock|intake receipts?|drop[- ]?off|devices? (?:at|in) the shop|spare parts?)\b/i;
const REPAIR_VI = /(\bIMEI\b|tiệm|linh kiện|trả máy|nhận máy|tiếp nhận máy|mật khẩu máy|biên nhận máy|gửi máy|mang máy tới|chờ trả|máy khách)/i;

const root = path.resolve(__dirname, '..');
function files(dir: string, re: RegExp): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' || d.name === 'dist' ? [] : files(p, re);
    return re.test(d.name) ? [p] : [];
  });
}
const hits = (list: string[], re: RegExp) =>
  list.flatMap((f) =>
    fs
      .readFileSync(f, 'utf8')
      .split('\n')
      .map((l, i) => [l, i] as const)
      .filter(([l]) => re.test(l))
      .map(([l, i]) => `${path.relative(root, f)}:${i + 1}: ${l.trim().slice(0, 120)}`),
  );

describe('Chữ ngành: dịch vụ sửa chữa, bảo trì tại nhà', () => {
  it('en.ts không còn chữ tiệm tóc', () => {
    expect(Object.entries(EN).filter(([k, v]) => SALON.test(v) || SALON.test(k))).toEqual([]);
  });
  it('bản dịch (giao diện + hướng dẫn) không còn chữ tiệm sửa máy', () => {
    const all = { ...EN, ...ONB_EN };
    expect(Object.entries(all).filter(([k, v]) => REPAIR_EN.test(v) || REPAIR_VI.test(k))).toEqual([]);
  });
  it('mã giao diện, máy chủ, dữ liệu mẫu không còn chữ tiệm sửa máy', () => {
    const src = [
      ...files(path.join(root, 'apps/web/src'), /\.tsx?$/),
      ...files(path.join(root, 'apps/server/src'), /\.ts$/),
      ...files(path.join(root, 'packages/shared/src'), /\.ts$/),
      ...files(path.join(root, 'scripts'), /\.(mjs|ts)$/),
    ];
    expect(hits(src, REPAIR_VI)).toEqual([]);
  });
  it('tài liệu, pháp lý, bộ cài, launcher không còn chữ tiệm sửa máy', () => {
    const docs = [
      ...['README.md', 'MIEN-TRU-TRACH-NHIEM.md', 'DIEU-KHOAN-BO-SUNG.md', 'SECURITY.md', 'CLAUDE.md', 'HUONG-DAN-NHANH.txt'].map((f) => path.join(root, f)).filter((f) => fs.existsSync(f)),
      ...files(path.join(root, 'docs'), /\.(md|txt|html)$/),
      ...files(path.join(root, 'installer'), /\.(nsi|nsh|txt)$/),
      ...files(path.join(root, 'launcher'), /\.(cs|manifest)$/),
    ];
    expect(hits(docs, REPAIR_VI)).toEqual([]);
    expect(hits(docs, REPAIR_EN)).toEqual([]);
  });
});
