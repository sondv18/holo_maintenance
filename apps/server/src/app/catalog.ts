// SPDX-License-Identifier: GPL-3.0-or-later
// Bảng giá công, danh sách nhân viên (kỹ năng, khu vực phụ trách, đơn giá giờ công), danh mục kỹ năng và khu vực.
import type { z } from 'zod';
import type { NamedDto, NamedInput, ServiceDto, ServiceInput, StaffDto, StaffInput } from '@maintenance/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { setSalary } from './payroll.ts';

export function serviceDto(r: Row): ServiceDto {
  return {
    id: r.id,
    name: r.name,
    groupName: r.group_name,
    price: r.price,
    commissionKind: r.commission_kind,
    commissionValue: r.commission_value,
    warrantyDays: r.warranty_days,
    sort: r.sort,
    active: !!r.active,
  };
}

export function staffDto(ctx: AppContext, r: Row): StaffDto {
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    userId: r.user_id,
    sort: r.sort,
    active: !!r.active,
    isTech: !!r.is_tech,
    hourlyRate: r.hourly_rate,
    skillIds: ctx.db.all<Row>('SELECT skill_id FROM staff_skills WHERE staff_id = ?', r.id).map((x) => x.skill_id as string),
    areaIds: ctx.db.all<Row>('SELECT area_id FROM staff_areas WHERE staff_id = ?', r.id).map((x) => x.area_id as string),
  };
}

// ---------- kỹ năng, khu vực
type NamedTable = 'skills' | 'areas';
const NAMED_LABEL: Record<NamedTable, string> = { skills: 'Kỹ năng', areas: 'Khu vực' };
const namedDto = (r: Row): NamedDto => ({ id: r.id, name: r.name, sort: r.sort, active: !!r.active });

export function listNamed(ctx: AppContext, table: NamedTable): NamedDto[] {
  return ctx.db.all<Row>(`SELECT * FROM ${table} ORDER BY active DESC, sort, name COLLATE NOCASE`).map(namedDto);
}

export function saveNamed(ctx: AppContext, actor: Actor, table: NamedTable, id: string | null, i: z.infer<typeof NamedInput>): NamedDto {
  requirePerm(actor, 'catalog.manage');
  if (ctx.db.get(`SELECT 1 FROM ${table} WHERE name = ? COLLATE NOCASE AND id <> ?`, i.name, id ?? '')) throw badRequest(`${NAMED_LABEL[table]} ${i.name} đã có`);
  const now = ctx.now();
  const nid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      if (!ctx.db.run(`UPDATE ${table} SET name=?, sort=?, active=?, updated_at=? WHERE id=?`, i.name, i.sort, i.active ? 1 : 0, now, id).changes) throw notFound(NAMED_LABEL[table]);
    } else ctx.db.run(`INSERT INTO ${table}(id, name, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?)`, nid, i.name, i.sort, i.active ? 1 : 0, now, now);
    ctx.audit(actor, `${table}.${id ? 'update' : 'create'}`, table, nid, i);
  });
  ctx.notify('catalog');
  return namedDto(ctx.db.get<Row>(`SELECT * FROM ${table} WHERE id = ?`, nid)!);
}

/** Kỹ năng gợi ý khi lập cơ sở lần đầu (đổi, thêm, ngưng được ở Cài đặt). */
export const DEFAULT_SKILLS = ['Điện', 'Nước', 'Điều hòa', 'Điện lạnh gia dụng'];
export function seedSkills(ctx: AppContext): void {
  const now = ctx.now();
  DEFAULT_SKILLS.forEach((name, k) => ctx.db.run('INSERT INTO skills(id, name, sort, active, created_at, updated_at) VALUES (?,?,?,1,?,?)', uuidv7(), name, k, now, now));
}

function writeLinks(ctx: AppContext, staffId: string, i: z.infer<typeof StaffInput>): void {
  for (const sk of i.skillIds) if (!ctx.db.get('SELECT 1 FROM skills WHERE id = ?', sk)) throw notFound('Kỹ năng');
  for (const ar of i.areaIds) if (!ctx.db.get('SELECT 1 FROM areas WHERE id = ?', ar)) throw notFound('Khu vực');
  ctx.db.run('DELETE FROM staff_skills WHERE staff_id = ?', staffId);
  ctx.db.run('DELETE FROM staff_areas WHERE staff_id = ?', staffId);
  for (const sk of new Set(i.skillIds)) ctx.db.run('INSERT INTO staff_skills(staff_id, skill_id) VALUES (?,?)', staffId, sk);
  for (const ar of new Set(i.areaIds)) ctx.db.run('INSERT INTO staff_areas(staff_id, area_id) VALUES (?,?)', staffId, ar);
}

/** Ai đăng nhập cũng xem được (để nhập phiếu, xem bảng); chỉ người có quyền mới sửa. */
export function listServices(ctx: AppContext): ServiceDto[] {
  return ctx.db.all<Row>('SELECT * FROM services ORDER BY active DESC, sort, name COLLATE NOCASE').map(serviceDto);
}

export function saveService(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof ServiceInput>): ServiceDto {
  requirePerm(actor, 'catalog.manage');
  if (i.commissionKind === 'percent' && i.commissionValue > 100) throw badRequest('Hoa hồng phần trăm tối đa 100');
  const now = ctx.now();
  const sid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const r = ctx.db.run(
        'UPDATE services SET name=?, group_name=?, price=?, commission_kind=?, commission_value=?, warranty_days=?, sort=?, active=?, updated_at=? WHERE id=?',
        i.name,
        i.groupName,
        i.price,
        i.commissionKind,
        i.commissionValue,
        i.warrantyDays,
        i.sort,
        i.active ? 1 : 0,
        now,
        id,
      );
      if (!r.changes) throw notFound('Công việc');
    } else {
      ctx.db.run(
        'INSERT INTO services(id, name, group_name, price, commission_kind, commission_value, warranty_days, sort, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        sid,
        i.name,
        i.groupName,
        i.price,
        i.commissionKind,
        i.commissionValue,
        i.warrantyDays,
        i.sort,
        i.active ? 1 : 0,
        now,
        now,
      );
    }
    ctx.audit(actor, id ? 'service.update' : 'service.create', 'service', sid, i);
  });
  ctx.notify('catalog');
  return serviceDto(ctx.db.get<Row>('SELECT * FROM services WHERE id = ?', sid)!);
}

export function listStaff(ctx: AppContext): StaffDto[] {
  return ctx.db.all<Row>('SELECT * FROM staff ORDER BY active DESC, sort, name COLLATE NOCASE').map((r) => staffDto(ctx, r));
}

export function saveStaff(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof StaffInput>): StaffDto {
  requirePerm(actor, 'catalog.manage');
  if (i.userId) {
    if (!ctx.db.get('SELECT 1 FROM users WHERE id = ?', i.userId)) throw badRequest('Tài khoản không tồn tại');
    if (ctx.db.get('SELECT 1 FROM staff WHERE user_id = ? AND id <> ?', i.userId, id ?? '')) throw badRequest('Tài khoản này đã gắn với nhân viên khác');
  }
  const now = ctx.now();
  const sid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', id);
      if (!cur) throw notFound('Nhân viên');
      ctx.db.run(
        'UPDATE staff SET name=?, phone=?, user_id=?, sort=?, active=?, is_tech=?, hourly_rate=?, updated_at=? WHERE id=?',
        i.name,
        i.phone,
        i.userId,
        i.sort,
        i.active ? 1 : 0,
        i.isTech ? 1 : 0,
        i.hourlyRate,
        now,
        id,
      );
      if (i.hourlyRate !== cur.hourly_rate) ctx.audit(actor, 'staff.hourly_rate', 'staff', id, { before: cur.hourly_rate, after: i.hourlyRate });
      // Cho nghỉ việc: thôi tính lương cứng từ hôm nay
      if (!i.active && cur.active) setSalary(ctx, actor, id, shopDay(ctx), 0);
    } else {
      ctx.db.run(
        'INSERT INTO staff(id, name, phone, user_id, sort, active, is_tech, hourly_rate, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        sid,
        i.name,
        i.phone,
        i.userId,
        i.sort,
        i.active ? 1 : 0,
        i.isTech ? 1 : 0,
        i.hourlyRate,
        now,
        now,
      );
    }
    writeLinks(ctx, sid, i);
    ctx.audit(actor, id ? 'staff.update' : 'staff.create', 'staff', sid, i);
  });
  ctx.notify('catalog');
  return staffDto(ctx, ctx.db.get<Row>('SELECT * FROM staff WHERE id = ?', sid)!);
}
