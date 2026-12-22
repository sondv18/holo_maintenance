// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { addMonths, countWords, jobDue, laborMinutes, laborPay, movingAverageCost, normalizeSearch, overlaps, roleCan, splitDiscount, translate } from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm và đếm chữ tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
    expect(countWords('Thay màn hình, pin zin')).toBe(5);
  });

  it('quyền theo vai trò (đặc tả mục 9)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'job.cancel')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('dispatcher', 'job.create')).toBe(true);
    expect(roleCan('dispatcher', 'dispatch.manage')).toBe(true);
    expect(roleCan('dispatcher', 'job.work')).toBe(false);
    expect(roleCan('tech', 'dispatch.manage')).toBe(false);
    expect(roleCan('tech', 'visit.work')).toBe(true);
    expect(roleCan('tech', 'part.issue')).toBe(true);
    expect(roleCan('storekeeper', 'stock.manage')).toBe(true);
    expect(roleCan('storekeeper', 'visit.work')).toBe(false);
  });

  it('BR-10 BR-16 tiền phải trả; BR-13 giá vốn bình quân; chia giảm giá khớp từng đồng', () => {
    expect(jobDue(0, 0, 50000)).toBe(50000);
    expect(jobDue(500000, 20000, 50000)).toBe(480000);
    expect(movingAverageCost(10, 100000, 10, 120000)).toBe(110000);
    expect(movingAverageCost(0, 0, 5, 90000)).toBe(90000);
    const s = splitDiscount([100000, 50000, 1], 10001);
    expect(s.reduce((a, b) => a + b, 0)).toBe(10001);
  });

  it('BR-31 trùng lịch tính cả thời gian di chuyển; BR-34 giờ công; BR-35 cộng tháng', () => {
    const H = 3_600_000;
    expect(overlaps(8 * H, 10 * H, 10 * H, 11 * H)).toBe(false);
    expect(overlaps(8 * H, 10 * H, 10 * H, 11 * H, 30 * 60_000)).toBe(true);
    expect(overlaps(8 * H, 9 * H, 11 * H, 12 * H, 30 * 60_000)).toBe(false);
    expect(laborMinutes(0, 90 * 60_000 + 29_000)).toBe(90);
    expect(laborPay(90, 60000)).toBe(90000);
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2027-11-15', 3)).toBe('2028-02-15');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });
});
