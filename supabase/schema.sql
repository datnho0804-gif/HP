-- ============================================================================
-- Hopphat TechOps Pro v2 — Supabase Schema (Offline-First Backup + 5-Table RLS)
-- Idempotent: chạy an toàn nhiều lần trong Supabase SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists vector;

-- ----------------------------------------------------------------------------
-- 0. Snapshot BackupBundle (tương thích /api/sync-backup)
-- ----------------------------------------------------------------------------
create table if not exists public.backup_snapshots (
  id              uuid primary key default gen_random_uuid(),
  device_id       text        not null,
  format          text        not null default 'hopphat-techops-backup',
  schema_version  integer     not null,
  app_version     text,
  checksum        text        not null check (checksum ~ '^[0-9a-f]{64}$'),
  exported_at     timestamptz not null,
  stored_at       timestamptz not null default now(),
  size_bytes      integer     not null check (size_bytes >= 0),
  counts          jsonb       not null default '{}'::jsonb,
  payload         jsonb       not null,
  constraint backup_snapshots_device_checksum_key unique (device_id, checksum)
);

create index if not exists backup_snapshots_device_stored_idx
  on public.backup_snapshots (device_id, stored_at desc);

create index if not exists backup_snapshots_stored_idx
  on public.backup_snapshots (stored_at desc);

revoke all on table public.backup_snapshots from anon, authenticated;

create or replace function public.prune_backup_snapshots(keep_per_device integer default 30)
returns integer
language sql
as $$
  with ranked as (
    select id, row_number() over (partition by device_id order by stored_at desc) as rn
    from public.backup_snapshots
  ), deleted as (
    delete from public.backup_snapshots b
    using ranked r
    where b.id = r.id and r.rn > greatest(keep_per_device, 1)
    returning 1
  )
  select count(*)::integer from deleted;
$$;

revoke all on function public.prune_backup_snapshots(integer) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Helper đọc role từ JWT (`field_engineer` | `admin` | `customer`)
-- ----------------------------------------------------------------------------
create or replace function public.current_app_role()
returns text
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'app_role', ''),
    'customer'
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. Năm bảng nghiệp vụ đám mây + pgvector + RLS 3 vai trò
-- ----------------------------------------------------------------------------

-- Bảng 1: Hồ sơ lý lịch máy (Machine Passports)
create table if not exists public.machine_passports (
  id                     uuid primary key default gen_random_uuid(),
  serial                 text        not null unique,
  model_code             text        not null,
  hmi_system             text,
  customer_name          text        not null,
  customer_address       text,
  operating_hours        integer     default 0,
  next_maintenance_hours integer     default 1500,
  remote_support_code    text, -- nhạy cảm nội bộ: ẩn với customer qua view/RLS
  lan_ip                 text,
  board_versions         jsonb       not null default '[]'::jsonb,
  events                 jsonb       not null default '[]'::jsonb,
  updated_at             timestamptz not null default now()
);

-- Bảng 2: Đám mây 40 ô nhớ Công thức (Calibration Recipes)
create table if not exists public.calibration_recipes (
  id           uuid primary key default gen_random_uuid(),
  passport_id  uuid references public.machine_passports(id) on delete set null,
  hmi_system   text        not null check (hmi_system in ('windows', 'linux')),
  slot         integer     check (slot is null or (slot between 1 and 40)),
  name         text        not null,
  product      text,
  values       jsonb       not null default '{}'::jsonb,
  notes        text,
  updated_at   timestamptz not null default now()
);

-- Bảng 3: Biên bản hiện trường & chữ ký điện tử (Field Reports)
create table if not exists public.field_reports (
  id                          uuid primary key default gen_random_uuid(),
  report_type                 text        not null,
  project_code                text        not null,
  passport_id                 uuid references public.machine_passports(id) on delete set null,
  customer_name               text        not null,
  model_code                  text        not null,
  serial                      text,
  technician_name             text        not null,
  values                      jsonb       not null default '{}'::jsonb,
  engineer_signature_data_url text,
  customer_signature_data_url text,
  status                      text        not null default 'nhap',
  updated_at                  timestamptz not null default now()
);

-- Bảng 4: Kho tri thức Sổ HP nhúng vector (pgvector) — NGHIÊM CẤM customer đọc tài liệu nội bộ
create table if not exists public.knowledge_chunks (
  id            uuid primary key default gen_random_uuid(),
  source_id     text        not null,
  title         text        not null,
  category      text        not null, -- 'ky-thuat' | 'quy-che' | 'schematics' | 'hrm-finance' | 'web-san-pham'
  internal_only boolean     not null default true,
  content       text        not null,
  embedding     vector(1536),
  updated_at    timestamptz not null default now()
);

-- Bảng 5: Nhật ký đồng bộ & kiểm toán nội bộ (Audit & Sync Logs)
create table if not exists public.knowledge_sync_logs (
  id             uuid primary key default gen_random_uuid(),
  folder_id      text        not null,
  verified_count integer     not null default 0,
  actor_role     text        not null default 'field_engineer',
  note           text,
  synced_at      timestamptz not null default now()
);

-- Bật Row Level Security trên toàn bộ 5 bảng
alter table public.machine_passports enable row level security;
alter table public.calibration_recipes enable row level security;
alter table public.field_reports enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.knowledge_sync_logs enable row level security;

-- Policy cho Kỹ sư dịch vụ (field_engineer) & Quản trị (admin): toàn quyền thao tác hiện trường
drop policy if exists staff_all_passports on public.machine_passports;
create policy staff_all_passports on public.machine_passports
  for all using (public.current_app_role() in ('field_engineer', 'admin'))
  with check (public.current_app_role() in ('field_engineer', 'admin'));

drop policy if exists staff_all_recipes on public.calibration_recipes;
create policy staff_all_recipes on public.calibration_recipes
  for all using (public.current_app_role() in ('field_engineer', 'admin'))
  with check (public.current_app_role() in ('field_engineer', 'admin'));

drop policy if exists staff_all_reports on public.field_reports;
create policy staff_all_reports on public.field_reports
  for all using (public.current_app_role() in ('field_engineer', 'admin'))
  with check (public.current_app_role() in ('field_engineer', 'admin'));

drop policy if exists staff_all_knowledge on public.knowledge_chunks;
create policy staff_all_knowledge on public.knowledge_chunks
  for all using (public.current_app_role() in ('field_engineer', 'admin'))
  with check (public.current_app_role() = 'admin');

drop policy if exists staff_all_sync_logs on public.knowledge_sync_logs;
create policy staff_all_sync_logs on public.knowledge_sync_logs
  for all using (public.current_app_role() in ('field_engineer', 'admin'))
  with check (public.current_app_role() in ('field_engineer', 'admin'));

-- Policy chặt chẽ cho Khách hàng (customer):
--  1. Tuyệt đối chặn đọc các chunk internal_only (sơ đồ điện, mật khẩu VNC, Base.vn, Sổ HP, HRM/tài chính)
drop policy if exists customer_public_knowledge_only on public.knowledge_chunks;
create policy customer_public_knowledge_only on public.knowledge_chunks
  for select using (
    public.current_app_role() = 'customer'
    and internal_only = false
    and category = 'web-san-pham'
  );

--  2. Khách hàng chỉ được xem biên bản đã hoàn tất (không sửa/xoá, không truy cập recipes nội bộ hay sync logs)
drop policy if exists customer_completed_reports_only on public.field_reports;
create policy customer_completed_reports_only on public.field_reports
  for select using (
    public.current_app_role() = 'customer'
    and status = 'hoan-tat'
  );

-- ============================================================================
-- v2.1 — Kho tri thức tự học (bổ sung cột, chạy lại không lỗi)
-- Ghi bởi /api/knowledge/harvest (tài liệu web theo mã máy, trust = 'reference')
-- và /api/knowledge/contribute (ca hiện trường, công thức, phần kỹ sư sửa).
-- Truy cập qua service role phía server; dữ liệu web KHÔNG ghi đè src/data.
-- ============================================================================
alter table public.knowledge_chunks add column if not exists chunk_id      text;
alter table public.knowledge_chunks add column if not exists content_hash  text;
alter table public.knowledge_chunks add column if not exists source_url    text;
alter table public.knowledge_chunks add column if not exists origin        text;
alter table public.knowledge_chunks add column if not exists trust         text;
alter table public.knowledge_chunks add column if not exists machine_codes text[] not null default '{}';
alter table public.knowledge_chunks add column if not exists fetched_at    timestamptz;

create unique index if not exists knowledge_chunks_chunk_id_key on public.knowledge_chunks (chunk_id);
create index if not exists knowledge_chunks_hash_idx on public.knowledge_chunks (content_hash);
create index if not exists knowledge_chunks_machine_codes_idx on public.knowledge_chunks using gin (machine_codes);
create index if not exists knowledge_chunks_updated_idx on public.knowledge_chunks (updated_at desc);

alter table public.knowledge_chunks drop constraint if exists knowledge_chunks_trust_check;
alter table public.knowledge_chunks add constraint knowledge_chunks_trust_check
  check (trust is null or trust in ('verified', 'field-verified', 'reference'));
