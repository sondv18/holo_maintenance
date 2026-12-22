// SPDX-License-Identifier: GPL-3.0-or-later
// Migration chỉ THÊM MỚI, không sửa migration đã phát hành. Thời gian lưu mili-giây UTC.
// Bảng nghiệp vụ: docs/02-dac-ta.md mục 10.

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '0001_init',
    sql: `
CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','dispatcher','tech','storekeeper')),
  active INTEGER NOT NULL DEFAULT 1,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  meta_json TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_time ON audit_log(created_at);
`,
  },
  {
    // Giai đoạn 1: công, nhân viên, kỹ năng, khu vực, khách, vật tư, kho, PHIẾU VIỆC, ĐIỀU PHỐI (lượt đến, giờ công),
    // bảo dưỡng định kỳ, tiền KTV thu hộ, thu chi, tiền công
    name: '0002_maintenance_core',
    sql: `
CREATE TABLE services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  group_name TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  commission_kind TEXT NOT NULL DEFAULT 'percent' CHECK (commission_kind IN ('percent','fixed')),
  commission_value INTEGER NOT NULL DEFAULT 0,
  warranty_days INTEGER NOT NULL DEFAULT 30,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Kỹ năng (điện, nước, điều hòa…) và khu vực phục vụ: danh mục tự khai, dùng để điều phối
CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE areas (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE staff (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  user_id TEXT REFERENCES users(id),
  is_tech INTEGER NOT NULL DEFAULT 1,
  hourly_rate INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE staff_skills (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  skill_id TEXT NOT NULL REFERENCES skills(id),
  PRIMARY KEY (staff_id, skill_id)
);
CREATE TABLE staff_areas (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  area_id TEXT NOT NULL REFERENCES areas(id),
  PRIMARY KEY (staff_id, area_id)
);

CREATE TABLE staff_service_rates (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  service_id TEXT NOT NULL REFERENCES services(id),
  kind TEXT NOT NULL CHECK (kind IN ('percent','fixed')),
  value INTEGER NOT NULL,
  PRIMARY KEY (staff_id, service_id)
);

CREATE TABLE staff_salaries (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  from_day TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (staff_id, from_day)
);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_customers_phone ON customers(phone) WHERE phone <> '';

-- Vật tư: tồn kho và giá vốn bình quân lưu sẵn, mọi thay đổi đi kèm một dòng stock_moves
CREATE TABLE parts (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'cái',
  price INTEGER NOT NULL DEFAULT 0,
  cost INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  min_stock INTEGER NOT NULL DEFAULT 0,
  warranty_days INTEGER NOT NULL DEFAULT 90,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_parts_sku ON parts(sku);

-- Bảo dưỡng định kỳ: mỗi kỳ đến hạn tạo một phiếu (chống tạo trùng bằng plan_id + plan_due)
CREATE TABLE maintenance_plans (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  address TEXT NOT NULL,
  area_id TEXT REFERENCES areas(id),
  skill_id TEXT REFERENCES skills(id),
  device TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  interval_months INTEGER NOT NULL CHECK (interval_months > 0),
  next_due TEXT NOT NULL,
  service_id TEXT REFERENCES services(id),
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_plans_due ON maintenance_plans(active, next_due);

-- Phiếu việc: một yêu cầu của khách từ lúc nhận tới lúc nghiệm thu
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  day TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new','scheduled','surveying','quoted','waiting_parts','working','checking','ready','done','cancelled')),
  result TEXT CHECK (result IN ('repaired','not_repaired')),
  status_at INTEGER NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  address TEXT NOT NULL,
  area_id TEXT REFERENCES areas(id),
  skill_id TEXT REFERENCES skills(id),
  device TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  serial TEXT NOT NULL DEFAULT '',
  issue TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  requested_at INTEGER,
  access_note TEXT NOT NULL DEFAULT '',
  intake_note TEXT NOT NULL DEFAULT '',
  estimate INTEGER NOT NULL DEFAULT 0,
  tech_staff_id TEXT REFERENCES staff(id),
  warranty_of TEXT REFERENCES jobs(id),
  plan_id TEXT REFERENCES maintenance_plans(id),
  plan_due TEXT,
  diagnosis TEXT NOT NULL DEFAULT '',
  quote_round INTEGER NOT NULL DEFAULT 0,
  inspection_fee INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  discount_reason TEXT NOT NULL DEFAULT '',
  first_checkin_at INTEGER,
  -- chốt lúc nghiệm thu
  due INTEGER NOT NULL DEFAULT 0,
  done_at INTEGER,
  done_day TEXT,
  done_by TEXT,
  signer_name TEXT NOT NULL DEFAULT '',
  signer_phone TEXT NOT NULL DEFAULT '',
  old_parts_returned INTEGER NOT NULL DEFAULT 0,
  ready_at INTEGER,
  cancelled_by TEXT,
  cancelled_at INTEGER,
  cancel_reason TEXT,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_jobs_status ON jobs(status, created_at);
CREATE INDEX idx_jobs_day ON jobs(day);
CREATE INDEX idx_jobs_done ON jobs(done_day);
CREATE INDEX idx_jobs_customer ON jobs(customer_id);
CREATE INDEX idx_jobs_serial ON jobs(serial);
CREATE INDEX idx_jobs_tech ON jobs(tech_staff_id, status);
CREATE INDEX idx_jobs_warranty ON jobs(warranty_of);
CREATE UNIQUE INDEX idx_jobs_plan_due ON jobs(plan_id, plan_due) WHERE plan_id IS NOT NULL;

-- Lượt đến nhà khách (lịch hẹn): một phiếu có thể nhiều lượt (khảo sát, sửa, hẹn lại)
CREATE TABLE visits (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL CHECK (kind IN ('survey','work','revisit','warranty','maintenance')),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','in_progress','done','cancelled')),
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL,
  checkin_at INTEGER,
  checkout_at INTEGER,
  note TEXT NOT NULL DEFAULT '',
  result_note TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL,
  CHECK (end_at > start_at)
);
CREATE INDEX idx_visits_job ON visits(job_id);
CREATE INDEX idx_visits_time ON visits(start_at, end_at);

-- Đội đi một lượt; giờ công (phút) và tiền giờ công chốt lúc check-out, day = ngày check-out
CREATE TABLE visit_staff (
  visit_id TEXT NOT NULL REFERENCES visits(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  lead INTEGER NOT NULL DEFAULT 0,
  minutes INTEGER NOT NULL DEFAULT 0,
  rate INTEGER NOT NULL DEFAULT 0,
  pay INTEGER NOT NULL DEFAULT 0,
  day TEXT,
  PRIMARY KEY (visit_id, staff_id)
);
CREATE INDEX idx_visit_staff_staff ON visit_staff(staff_id);
CREATE INDEX idx_visit_staff_day ON visit_staff(day);

-- Hạng mục báo giá: vật tư hoặc công; khách duyệt từng dòng
CREATE TABLE job_lines (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL CHECK (kind IN ('part','labor')),
  part_id TEXT REFERENCES parts(id),
  service_id TEXT REFERENCES services(id),
  name TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  price INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','declined')),
  round INTEGER NOT NULL DEFAULT 1,
  staff_id TEXT REFERENCES staff(id),
  issued_qty INTEGER NOT NULL DEFAULT 0 CHECK (issued_qty >= 0),
  cost INTEGER NOT NULL DEFAULT 0,
  warranty_days INTEGER NOT NULL DEFAULT 0,
  warranty_until INTEGER,
  under_warranty INTEGER NOT NULL DEFAULT 0,
  warranty_line_id TEXT REFERENCES job_lines(id),
  discount_share INTEGER NOT NULL DEFAULT 0,
  commission INTEGER NOT NULL DEFAULT 0,
  decided_by TEXT,
  decided_at INTEGER,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_lines_job ON job_lines(job_id);
CREATE INDEX idx_job_lines_part ON job_lines(part_id);

CREATE TABLE stock_moves (
  id TEXT PRIMARY KEY,
  part_id TEXT NOT NULL REFERENCES parts(id),
  kind TEXT NOT NULL CHECK (kind IN ('in','issue','return','adjust')),
  qty INTEGER NOT NULL,
  unit_cost INTEGER NOT NULL DEFAULT 0,
  job_id TEXT REFERENCES jobs(id),
  line_id TEXT REFERENCES job_lines(id),
  supplier TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_stock_moves_part ON stock_moves(part_id, created_at);
CREATE INDEX idx_stock_moves_job ON stock_moves(job_id);

-- Tiền KTV thu hộ nộp lại quỹ
CREATE TABLE cod_remits (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cod_remits_day ON cod_remits(day);

CREATE TABLE job_payments (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL CHECK (kind IN ('deposit','payment','refund')),
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  collector_staff_id TEXT REFERENCES staff(id),
  remit_id TEXT REFERENCES cod_remits(id),
  client_key TEXT UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_payments_job ON job_payments(job_id);
CREATE INDEX idx_job_payments_day ON job_payments(day);
CREATE INDEX idx_job_payments_cod ON job_payments(collector_staff_id, remit_id);

-- Lịch sử phiếu: chỉ thêm, không sửa, không xóa
CREATE TABLE job_events (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT NOT NULL DEFAULT '',
  meta_json TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_events_job ON job_events(job_id, created_at);

CREATE TABLE job_photos (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  kind TEXT NOT NULL DEFAULT 'before',
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_job_photos_job ON job_photos(job_id);
CREATE TABLE cash_entries (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('in','out')),
  category TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','transfer','card')),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  deleted_by TEXT,
  deleted_at INTEGER
);
CREATE INDEX idx_cash_entries_day ON cash_entries(day);

CREATE TABLE cash_counts (
  day TEXT PRIMARY KEY,
  counted INTEGER NOT NULL,
  expected INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE payroll_items (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bonus','penalty','advance','salary')),
  amount INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX idx_payroll_items_day ON payroll_items(day);

CREATE TABLE payroll_periods (
  id TEXT PRIMARY KEY,
  from_day TEXT NOT NULL,
  to_day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'closed' CHECK (status IN ('closed','reopened')),
  closed_by TEXT,
  closed_at INTEGER NOT NULL,
  reopened_by TEXT,
  reopened_at INTEGER,
  reopen_reason TEXT
);
`,
  },
];
