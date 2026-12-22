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
  role TEXT NOT NULL CHECK (role IN ('owner','manager','dispatcher','driver','hub')),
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
    // Giai đoạn 1: tuyến và bảng phí, nhân viên, xe, người gửi, VẬN ĐƠN, kiện và quét kiện, CHUYẾN GIAO (điểm dừng, lần giao,
    // bàn giao tài xế, chi phí chuyến), tiền đơn, đối soát tài xế, khiếu nại / mất / hỏng, ĐỐI SOÁT NGƯỜI GỬI, thu chi, tiền công
    name: '0002_delivery_core',
    sql: `
-- Tuyến giao: phí cơ bản tới mức trọng lượng cơ bản (Cài đặt) + phí mỗi kg vượt; cam kết giờ giao
CREATE TABLE routes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  base_fee INTEGER NOT NULL CHECK (base_fee >= 0),
  extra_per_kg INTEGER NOT NULL DEFAULT 0,
  sla_hours INTEGER NOT NULL DEFAULT 0,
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
  is_driver INTEGER NOT NULL DEFAULT 1,
  hourly_rate INTEGER NOT NULL DEFAULT 0,
  per_drop INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE staff_routes (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  route_id TEXT NOT NULL REFERENCES routes(id),
  PRIMARY KEY (staff_id, route_id)
);
CREATE TABLE staff_salaries (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  from_day TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (staff_id, from_day)
);

-- Người gửi (khách hàng) và tài khoản nhận tiền thu hộ
CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account_no TEXT NOT NULL DEFAULT '',
  bank_account_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_customers_phone ON customers(phone) WHERE phone <> '';

CREATE TABLE vehicles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'motorbike' CHECK (kind IN ('motorbike','van','truck')),
  plate TEXT NOT NULL DEFAULT '',
  payload_kg INTEGER NOT NULL CHECK (payload_kg > 0),
  fuel_per_100km INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Vận đơn. fee = shipping + cod_fee + express_fee (chốt lúc tạo, tính lại khi cân lại / sửa); phí thực = fee + surcharge − discount
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  day TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new','in_hub','sorted','out','failed','delivered','returning','returned','lost','cancelled')),
  status_at INTEGER NOT NULL,
  sender_id TEXT NOT NULL REFERENCES customers(id),
  sender_address TEXT NOT NULL DEFAULT '',
  receiver_name TEXT NOT NULL,
  receiver_phone TEXT NOT NULL,
  receiver_address TEXT NOT NULL,
  route_id TEXT REFERENCES routes(id),
  inspect TEXT NOT NULL DEFAULT 'view' CHECK (inspect IN ('no','view','try')),
  call_before INTEGER NOT NULL DEFAULT 1,
  time_slot TEXT NOT NULL DEFAULT 'any' CHECK (time_slot IN ('any','morning','afternoon','evening')),
  due_at INTEGER,
  delivery_note TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  declared_value INTEGER NOT NULL DEFAULT 0,
  cod INTEGER NOT NULL DEFAULT 0 CHECK (cod >= 0),
  fee_payer TEXT NOT NULL DEFAULT 'sender' CHECK (fee_payer IN ('sender','receiver')),
  express INTEGER NOT NULL DEFAULT 0,
  weight_g INTEGER NOT NULL DEFAULT 0,
  charge_g INTEGER NOT NULL DEFAULT 0,
  shipping INTEGER NOT NULL DEFAULT 0,
  cod_fee INTEGER NOT NULL DEFAULT 0,
  express_fee INTEGER NOT NULL DEFAULT 0,
  fee INTEGER NOT NULL DEFAULT 0,
  surcharge INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  fee_reason TEXT NOT NULL DEFAULT '',
  return_fee INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER,
  trip_id TEXT,
  received_at INTEGER,
  sorted_at INTEGER,
  out_at INTEGER,
  delivered_at INTEGER,
  received_by TEXT NOT NULL DEFAULT '',
  closed_at INTEGER,
  closed_day TEXT,
  payout_id TEXT,
  cancel_reason TEXT,
  cancelled_by TEXT,
  search_text TEXT NOT NULL DEFAULT '',
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_orders_status ON orders(status, created_at);
CREATE INDEX idx_orders_day ON orders(day);
CREATE INDEX idx_orders_closed ON orders(closed_day);
CREATE INDEX idx_orders_sender ON orders(sender_id, status);
CREATE INDEX idx_orders_route ON orders(route_id, status);
CREATE INDEX idx_orders_payout ON orders(payout_id);

-- Kiện: mã kiện = mã đơn + số thứ tự; vị trí hiện tại (trong kho, trên xe của tài xế nào…)
CREATE TABLE parcels (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  seq INTEGER NOT NULL,
  code TEXT NOT NULL UNIQUE,
  weight_g INTEGER NOT NULL CHECK (weight_g > 0),
  length_cm INTEGER NOT NULL DEFAULT 0,
  width_cm INTEGER NOT NULL DEFAULT 0,
  height_cm INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','in_hub','on_trip','delivered','returned','lost')),
  trip_id TEXT,
  holder_staff_id TEXT REFERENCES staff(id),
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_parcels_order ON parcels(order_id);

-- Lịch sử quét từng kiện: chỉ thêm (BR-07)
CREATE TABLE parcel_scans (
  id TEXT PRIMARY KEY,
  parcel_id TEXT NOT NULL REFERENCES parcels(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL,
  trip_id TEXT,
  staff_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_parcel_scans_order ON parcel_scans(order_id, created_at);
CREATE INDEX idx_parcel_scans_parcel ON parcel_scans(parcel_id, created_at);

-- Chuyến giao: tuyến, tài xế, xe; giờ công và tiền giờ công chốt khi về (pay_day = ngày về)
CREATE TABLE trips (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  day TEXT NOT NULL,
  route_id TEXT REFERENCES routes(id),
  driver_staff_id TEXT NOT NULL REFERENCES staff(id),
  vehicle_id TEXT REFERENCES vehicles(id),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','in_progress','done','cancelled')),
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL,
  checkin_at INTEGER,
  checkout_at INTEGER,
  km INTEGER NOT NULL DEFAULT 0,
  minutes INTEGER NOT NULL DEFAULT 0,
  rate INTEGER NOT NULL DEFAULT 0,
  pay INTEGER NOT NULL DEFAULT 0,
  pay_day TEXT,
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
CREATE INDEX idx_trips_time ON trips(start_at, end_at);
CREATE INDEX idx_trips_driver ON trips(driver_staff_id, start_at);
CREATE INDEX idx_trips_vehicle ON trips(vehicle_id, start_at);
CREATE INDEX idx_trips_payday ON trips(pay_day);

-- Điểm dừng: đơn trên chuyến
CREATE TABLE trip_stops (
  trip_id TEXT NOT NULL REFERENCES trips(id),
  order_id TEXT NOT NULL REFERENCES orders(id),
  seq INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','delivered','failed','handed_over','removed')),
  added_at INTEGER NOT NULL,
  PRIMARY KEY (trip_id, order_id)
);
CREATE INDEX idx_trip_stops_order ON trip_stops(order_id);

-- Lần giao: thành công (bằng chứng, tiền thu) hoặc thất bại (lý do, hẹn lại / hoàn). drop_pay = tiền công mỗi đơn chốt lúc giao
CREATE TABLE attempts (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  trip_id TEXT NOT NULL REFERENCES trips(id),
  staff_id TEXT NOT NULL REFERENCES staff(id),
  n INTEGER NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('delivered','failed')),
  reason TEXT,
  action TEXT CHECK (action IN ('retry','return')),
  retry_at INTEGER,
  received_by TEXT NOT NULL DEFAULT '',
  relation TEXT NOT NULL DEFAULT '',
  collected INTEGER NOT NULL DEFAULT 0,
  method TEXT,
  photo_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  drop_pay INTEGER NOT NULL DEFAULT 0,
  day TEXT NOT NULL,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_attempts_order ON attempts(order_id);
CREATE INDEX idx_attempts_day ON attempts(day);
-- BR-14: một đơn chỉ có một lần giao thành công
CREATE UNIQUE INDEX idx_attempts_one_delivery ON attempts(order_id) WHERE result = 'delivered';

-- Bàn giao đơn giữa hai chuyến (hai tài xế)
CREATE TABLE handovers (
  id TEXT PRIMARY KEY,
  from_trip_id TEXT NOT NULL REFERENCES trips(id),
  to_trip_id TEXT NOT NULL REFERENCES trips(id),
  order_ids TEXT NOT NULL,
  parcels INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);

-- Đối soát tài xế: nộp tiền thu hộ (cod), được hoàn chi phí chuyến đã ứng (expense); amount = cod − expense (có thể âm)
CREATE TABLE cod_remits (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  cod INTEGER NOT NULL DEFAULT 0,
  expense INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL,
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cod_remits_day ON cod_remits(day);

-- Tiền của đơn: phí người gửi trả tại quầy (fee), tiền thu của người nhận khi giao (collect), hoàn phí (refund)
CREATE TABLE order_payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL CHECK (kind IN ('fee','collect','refund')),
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  day TEXT NOT NULL,
  collector_staff_id TEXT REFERENCES staff(id),
  remit_id TEXT REFERENCES cod_remits(id),
  attempt_id TEXT REFERENCES attempts(id),
  client_key TEXT UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_order_payments_order ON order_payments(order_id);
CREATE INDEX idx_order_payments_day ON order_payments(day);
CREATE INDEX idx_order_payments_cod ON order_payments(collector_staff_id, remit_id);

-- Chi phí chuyến: tài xế ứng (hoàn khi đối soát) hoặc cơ sở trả (ghi chi ngay, cash_entry_id)
CREATE TABLE trip_costs (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id),
  kind TEXT NOT NULL CHECK (kind IN ('fuel','toll','parking','other')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  liters INTEGER NOT NULL DEFAULT 0,
  paid_by TEXT NOT NULL CHECK (paid_by IN ('driver','company')),
  staff_id TEXT REFERENCES staff(id),
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  remit_id TEXT REFERENCES cod_remits(id),
  cash_entry_id TEXT,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_trip_costs_trip ON trip_costs(trip_id);
CREATE INDEX idx_trip_costs_day ON trip_costs(day);
CREATE INDEX idx_trip_costs_unsettled ON trip_costs(staff_id, remit_id);

-- Đối soát người gửi: chuyển trả tiền thu hộ (trừ phí), cộng bồi thường; amount có thể âm (người gửi còn nợ phí)
CREATE TABLE payouts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  orders INTEGER NOT NULL,
  cod INTEGER NOT NULL DEFAULT 0,
  fees INTEGER NOT NULL DEFAULT 0,
  compensation INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card')),
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  cash_entry_id TEXT,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_payouts_customer ON payouts(customer_id, created_at);
CREATE INDEX idx_payouts_day ON payouts(day);

-- Khiếu nại, hỏng, thất lạc và bồi thường
CREATE TABLE claims (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  parcel_id TEXT REFERENCES parcels(id),
  kind TEXT NOT NULL CHECK (kind IN ('damage','loss','complaint')),
  description TEXT NOT NULL,
  requested INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','accepted','rejected')),
  amount INTEGER NOT NULL DEFAULT 0,
  responsible_staff_id TEXT REFERENCES staff(id),
  deduct_amount INTEGER NOT NULL DEFAULT 0,
  payroll_item_id TEXT,
  reason TEXT NOT NULL DEFAULT '',
  payout_id TEXT REFERENCES payouts(id),
  decided_day TEXT,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  decided_by TEXT,
  decided_at INTEGER
);
CREATE INDEX idx_claims_order ON claims(order_id);
CREATE INDEX idx_claims_state ON claims(state, created_at);

-- Lịch sử đơn: chỉ thêm, không sửa, không xóa
CREATE TABLE order_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT NOT NULL DEFAULT '',
  meta_json TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_order_events_order ON order_events(order_id, created_at);

CREATE TABLE order_photos (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  attempt_id TEXT,
  kind TEXT NOT NULL DEFAULT 'intake',
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_order_photos_order ON order_photos(order_id);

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
  {
    // 0.1.1: mã BIN ngân hàng của người gửi để sinh VietQR khi chuyển trả (BR-35). Dữ liệu cũ giữ nguyên, đọc theo tên ngân hàng.
    name: '0003_customer_bank_bin',
    sql: `ALTER TABLE customers ADD COLUMN bank_bin TEXT NOT NULL DEFAULT '';`,
  },
];
