-- ============================================================================
-- Hopphat TechOps Pro v2 — Supabase schema (BACKUP TÙY CHỌN, Single-User)
-- Owner: Track A
--
-- Nguồn dữ liệu chính là IndexedDB (Dexie) trên máy. Supabase chỉ lưu snapshot
-- BackupBundle do /api/sync-backup gửi lên (server dùng SUPABASE_SERVICE_ROLE_KEY).
--
-- Chế độ cá nhân: KHÔNG bảng user/customer, KHÔNG RBAC, KHÔNG RLS policy.
-- Chạy file này trong Supabase SQL Editor (idempotent — chạy lại không lỗi).
-- ============================================================================

create extension if not exists pgcrypto;

create table if not exists public.backup_snapshots (
  id              uuid primary key default gen_random_uuid(),
  device_id       text        not null,
  format          text        not null default 'hopphat-techops-backup',
  schema_version  integer     not null,
  app_version     text,
  -- SHA-256 hex của canonical JSON phần data (kiểm lại khi khôi phục)
  checksum        text        not null check (checksum ~ '^[0-9a-f]{64}$'),
  exported_at     timestamptz not null,
  stored_at       timestamptz not null default now(),
  size_bytes      integer     not null check (size_bytes >= 0),
  counts          jsonb       not null default '{}'::jsonb,
  payload         jsonb       not null,
  constraint backup_snapshots_device_checksum_key unique (device_id, checksum)
);

comment on table public.backup_snapshots is
  'Snapshot BackupBundle (Passport, Recipe 40 ô nhớ / danh sách Cấu hình Linux, 7 E-Forms, vật tư, phiên hiệu chỉnh, cài đặt).';

create index if not exists backup_snapshots_device_stored_idx
  on public.backup_snapshots (device_id, stored_at desc);

create index if not exists backup_snapshots_stored_idx
  on public.backup_snapshots (stored_at desc);

-- Chỉ server (service_role) truy cập bảng này qua /api/sync-backup; app không dùng anon key.
-- Thu hồi quyền mặc định của anon/authenticated để anon key công khai của project không đọc được bản sao lưu.
-- Đây là GRANT của Postgres (không phải RLS/RBAC) và không ảnh hưởng luồng Single-User.
revoke all on table public.backup_snapshots from anon, authenticated;

-- ----------------------------------------------------------------------------
-- Dọn bản cũ (tùy chọn): giữ 30 snapshot mới nhất cho mỗi thiết bị.
--   select public.prune_backup_snapshots(30);
-- ----------------------------------------------------------------------------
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
