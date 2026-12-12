/**
 * [FR-001][FR-003][NFR-008][INT-ACC-04] 註冊與驗證資料
 * [FR-004][FR-024][NFR-005][NFR-008][INT-ACC-05] 公開投影與刪帳後保留
 * [NFR-010][NFR-005][INT-INF-04] 0000 遷移、RLS 與直接存取權限
 * 僅驗證 0000 的資料庫契約，尚不包含 0001 本人／管理員政策或 HTTP 流程。
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const migration = 'supabase/migrations/0000_account_schema.sql'
const image = 'public.ecr.aws/supabase/postgres:17.12.0.006'
let container: string

function sql(input: string) {
  return execFileSync('docker', [
    'exec', '-i', container, 'psql', '-XqAt', '-U', 'postgres', '-d', 'postgres',
    '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose',
  ], { input, encoding: 'utf8', stdio: 'pipe', timeout: 10000 }).trim()
}

beforeAll(() => {
  // 專用容器，不對外開放連線，也不掛載開發資料庫。
  container = execFileSync('docker', [
    'run', '--rm', '-d', '--network', 'none', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', image,
  ], { encoding: 'utf8', timeout: 180000 }).trim()
  execFileSync('docker', [
    'exec', container, 'sh', '-ec',
    'until pg_isready -q -h 127.0.0.1 -U postgres; do sleep 0.2; done',
  ], { timeout: 30000 })
  sql(readFileSync(migration, 'utf8'))
}, 220000)

afterAll(() => {
  if (container) execFileSync('docker', ['rm', '-f', container], { timeout: 10000 })
}, 15000)

// 每次以獨立連線執行，包含預期失敗的交易都會在斷線時回滾。
const member = `
  BEGIN;
  INSERT INTO public.users (id, email, nickname)
  VALUES (gen_random_uuid(), 'Reader@example.test', '讀者');
`
const token = `
  INSERT INTO public.email_verification_tokens (user_id, token_hash, expires_at)
  SELECT id, encode(sha256(id::text::bytea), 'hex'), now() + interval '1 hour' FROM public.users;
`

describe('[FR-001][FR-003][NFR-008][INT-ACC-04] 註冊與驗證資料', () => {
  it('[FR-001][FR-003][INT-ACC-04] 新會員啟用、未驗證且尚無評價', () => {
    expect(sql(`${member}
      SELECT role, is_active, is_email_verified, average_rating IS NULL,
             registered_at IS NOT NULL, updated_at IS NOT NULL, deleted_at IS NULL
      FROM public.users;
    `)).toBe('MEMBER|t|f|t|t|t|t')
  })

  it('[FR-001][INT-ACC-04] 大小寫不同的同信箱不能重複註冊', () => {
    expect(() => sql(`${member}
      INSERT INTO public.users (id, email, nickname)
      VALUES (gen_random_uuid(), 'reader@example.test', '另一讀者');
    `)).toThrow(/23505.*uq_users_email_active/)
  })

  it('[FR-003][NFR-008][INT-ACC-04] 驗證表僅保留雜湊及必要欄位，雜湊不可重複', () => {
    expect(sql(`${member}${token}
      SELECT string_agg(key, ',' ORDER BY key)
      FROM public.email_verification_tokens t, jsonb_object_keys(to_jsonb(t)) AS key
      WHERE used_at IS NULL AND created_at < expires_at;
    `)).toBe('created_at,expires_at,id,token_hash,used_at,user_id')
    expect(() => sql(member + token + token)).toThrow(/23505.*token_hash/)
  })

  it('[FR-003][INT-ACC-04] 驗證資料必須關聯既有會員，移除會員列時一併清除', () => {
    expect(() => sql(`
      INSERT INTO public.email_verification_tokens (user_id, token_hash, expires_at)
      VALUES (gen_random_uuid(), encode(sha256(gen_random_uuid()::text::bytea), 'hex'), now());
    `)).toThrow(/23503/)
    expect(sql(`${member}${token}
      DELETE FROM public.users;
      SELECT count(*) FROM public.email_verification_tokens;
    `)).toBe('0')
  })
})

describe('[FR-004][FR-024][NFR-005][NFR-008][INT-ACC-05] 個人檔案', () => {
  it.each([
    "nickname = '   '",
    "nickname = repeat('字', 51)",
    "role = 'OTHER'",
    'average_rating = 0.9',
    'average_rating = 5.1',
  ])('[FR-004][INT-ACC-05] 拒絕非法欄位 %s', (assignment) => {
    expect(() => sql(`${member} UPDATE public.users SET ${assignment};`)).toThrow(/23514/)
  })

  it('[FR-024][NFR-008][INT-ACC-05] 清空信箱後可重新註冊，保留多筆去識別化列', () => {
    expect(sql(`${member}
      UPDATE public.users SET email = NULL, is_active = false, deleted_at = now();
      INSERT INTO public.users (id, email, nickname) VALUES
        (gen_random_uuid(), NULL, '已刪除使用者'),
        (gen_random_uuid(), 'reader@example.test', '新會員');
      SELECT count(*), count(email) FROM public.users;
    `)).toBe('3|1')
  })

  it.each(['anon', 'authenticated'])('[FR-004][FR-024][NFR-005][INT-ACC-05] %s 僅見公開三欄且保留已刪帳評價', (role) => {
    expect(sql(`${member}
      UPDATE public.users SET nickname = '已刪除使用者', email = NULL,
        is_active = false, deleted_at = now(), average_rating = 4.5;
      SET LOCAL ROLE ${role};
      SELECT to_jsonb(p) = jsonb_build_object('id', id, 'nickname', '已刪除使用者', 'average_rating', 4.5)
      FROM public.public_user_profiles p;
    `)).toBe('t')
  })
})

describe('[NFR-010][NFR-005][INT-INF-04] 0000 平台權限', () => {
  it('[NFR-010][NFR-005][INT-INF-04] 兩表啟用 RLS，0001 前 authenticated 有查詢權但無可見私有列', () => {
    expect(sql(`${member}
      SELECT count(*) FROM pg_class WHERE relrowsecurity
        AND oid IN ('public.users'::regclass, 'public.email_verification_tokens'::regclass);
      SET LOCAL ROLE authenticated;
      SELECT count(*) FROM public.users;
    `)).toBe('2\n0')
  })

  it.each(['anon', 'authenticated'])('[NFR-005][INT-INF-04] %s 無直寫權也無驗證表讀權', (role) => {
    expect(sql(`
      SELECT name FROM (VALUES ('users'), ('email_verification_tokens'), ('public_user_profiles')) AS t(name)
      WHERE has_table_privilege('${role}', 'public.' || name, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
         OR (name = 'email_verification_tokens' AND has_table_privilege('${role}', 'public.' || name, 'SELECT'));
    `)).toBe('')
    if (role === 'anon') {
      expect(() => sql(`${member} SET LOCAL ROLE anon; SELECT * FROM public.users;`)).toThrow(/42501/)
    }
  })

  it('[NFR-010][INT-INF-04] service_role 可寫入帳號並讀寫驗證資料，支援依會員查最新紀錄', () => {
    expect(sql(`
      SET ROLE service_role;
      ${member}${token}
      SELECT count(*) FROM public.email_verification_tokens;
      SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_evt_user_created';
    `)).toMatch(/^1\n.*\(user_id, created_at DESC\)$/)
  })
})
