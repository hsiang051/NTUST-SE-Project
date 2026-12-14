/**
 * [NFR-010][INT-INF-04] Complete ordered replay against Supabase PostgreSQL.
 * [NFR-005][NFR-006][INT-INF-04] Effective table, column and RPC privileges.
 * [FR-028][BR-012][INT-ADM-06] Singleton initialization.
 */
import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { browser, databaseBaseline, quote } from './database-baseline.fixture'

const migrationNames = [
  '0000_account_schema.sql',
  '0001_baseline_security.sql',
  '0002_audit_logs.sql',
  '0003_system_settings.sql',
  '0004_immutable_auth_email.sql',
  '0005_listing.sql',
  '0006_orders_and_shipments.sql',
  '0007_order_rpcs.sql',
  '0008_disputes_and_reviews.sql',
  '0009_after_sales_rpcs.sql',
  '0010_account_lifecycle.sql',
  '0011_cron_expiry.sql',
  '0012_account_registration.sql',
]

const businessTables = [
  'audit_logs', 'books', 'disputes', 'email_verification_tokens', 'listing_photos',
  'listings', 'orders', 'reviews', 'shipments', 'system_settings', 'users',
]

const writeAndPrivilegedRpcs = [
  'append_audit_log(uuid,text,text,uuid,jsonb,jsonb,text)',
  'list_audit_logs_for_admin(uuid,integer,integer)',
  'update_deadline_hours(uuid,text,integer)',
  'listing_create(uuid,jsonb)',
  'listing_edit(uuid,uuid,jsonb)',
  'listing_delist(uuid,uuid)',
  'listing_relist(uuid,uuid,jsonb)',
  'listing_force_delist(uuid,uuid)',
  'create_order_atomic(uuid,uuid,text,text,text,text,text,text)',
  'ship_order_atomic(uuid,uuid,text,text,timestamptz)',
  'mark_order_picked_up_atomic(uuid,uuid)',
  'confirm_order_receipt_atomic(uuid,uuid,timestamptz)',
  'cancel_order_atomic(uuid,uuid,timestamptz,text)',
  'read_order_recipient_pii_for_admin(uuid,uuid,text,uuid)',
  'create_dispute_atomic(uuid,uuid,text,text[],timestamptz)',
  'respond_dispute_atomic(uuid,uuid,text,text[])',
  'adjudicate_dispute_atomic(uuid,uuid,text)',
  'submit_review_atomic(uuid,uuid,smallint,timestamptz,text)',
  'consume_email_verification_token(text)',
  'rotate_email_verification_token(uuid,text)',
  'register_user_with_verification_token(uuid,text,text,text,timestamptz)',
  'delete_user_account_data(uuid)',
  'set_user_active_status(uuid,uuid,boolean)',
  'grant_user_admin(uuid,uuid)',
  'process_expired_orders()',
]

const db = databaseBaseline(12)

describe('[NFR-010][INT-INF-04] Migration 正式執行順序與資料庫資產', () => {
  it('[NFR-010][INT-INF-04] 逐一套用完整且唯一的正式檔案', () => {
    expect(readdirSync('supabase/migrations').filter(name => name.endsWith('.sql')).sort())
      .toEqual(migrationNames)
    expect(db.sql(`SELECT to_regprocedure('public.process_expired_orders()') IS NOT NULL;`)).toBe('t')
  })

  it('[NFR-010][NFR-005][INT-INF-04] 業務表啟用 RLS，公開投影與資料保護觸發器就緒', () => {
    expect(db.sql(`SELECT relname FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relrowsecurity
        AND relname IN (${businessTables.map(quote).join(',')})
      ORDER BY relname;`)).toBe(businessTables.join('\n'))
    expect(db.sql(`SELECT relname FROM pg_class
      WHERE relnamespace = 'public'::regnamespace AND relkind = 'v'
        AND relname IN ('browse_active_listings', 'public_user_profiles', 'public_reviews')
      ORDER BY relname;`)).toBe('browse_active_listings\npublic_reviews\npublic_user_profiles')
    expect(db.sql(`SELECT tgname FROM pg_trigger
      WHERE NOT tgisinternal AND tgname IN (
        'trg_audit_logs_immutable', 'trg_auth_users_immutable_email', 'trg_reviews_immutable'
      )
      ORDER BY tgname;`)).toBe('trg_audit_logs_immutable\ntrg_auth_users_immutable_email\ntrg_reviews_immutable')
  })

  it('[NFR-010][INT-INF-04] 建立訂單與 ISBN 的部分唯一索引和業務外鍵', () => {
    expect(db.sql(`SELECT indexrelid::regclass::text FROM pg_index
      WHERE indisunique AND indpred IS NOT NULL AND indexrelid IN (
        'public.books_isbn_uq'::regclass, 'public.uq_orders_active_listing'::regclass
      ) ORDER BY indexrelid::regclass::text;`)).toBe('books_isbn_uq\nuq_orders_active_listing')
    expect(db.sql(`SELECT count(*) FROM pg_constraint
      WHERE contype = 'f' AND conrelid IN (
        'public.listings'::regclass, 'public.listing_photos'::regclass, 'public.orders'::regclass,
        'public.shipments'::regclass, 'public.disputes'::regclass, 'public.reviews'::regclass
      );`)).toBe('14')
  })
})

describe('[NFR-005][NFR-006][INT-INF-04] 角色有效權限', () => {
  it('[NFR-005][INT-INF-04] 每支特權 RPC 都存在且只有伺服器角色可執行', () => {
    const result = db.sql(`SELECT signature,
      coalesce(has_function_privilege('anon', to_regprocedure(signature), 'EXECUTE'), false),
      coalesce(has_function_privilege('authenticated', to_regprocedure(signature), 'EXECUTE'), false),
      coalesce(has_function_privilege('service_role', to_regprocedure(signature), 'EXECUTE'), false)
      FROM unnest(ARRAY[${writeAndPrivilegedRpcs.map(name => quote('public.' + name)).join(',')}])
        WITH ORDINALITY AS rpc(signature, position) ORDER BY position;`)
    expect(result.split('\n')).toEqual(writeAndPrivilegedRpcs.map(name => 'public.' + name + '|f|f|t'))
  })

  it('[NFR-005][INT-INF-04] PostgreSQL 預設函式權限沒有重新引入前端 EXECUTE', () => {
    expect(db.sql(`BEGIN;
      CREATE FUNCTION public.test_baseline_default_function_acl() RETURNS integer LANGUAGE sql AS 'SELECT 1';
      SELECT has_function_privilege('anon', 'public.test_baseline_default_function_acl()', 'EXECUTE'),
        has_function_privilege('authenticated', 'public.test_baseline_default_function_acl()', 'EXECUTE');
      ROLLBACK;`)).toBe('f|f')
  })

  it('[NFR-005][NFR-006][INT-INF-04] 瀏覽器角色無業務表寫入權，無法讀取訂單敏感欄', () => {
    const rights = db.sql(`SELECT dbrole, tablename FROM unnest(ARRAY['anon', 'authenticated']) AS dbrole
      CROSS JOIN unnest(ARRAY[${businessTables.map(quote).join(',')}]) AS tablename
      WHERE has_table_privilege(dbrole, ('public.' || tablename)::regclass, 'INSERT,UPDATE,DELETE,TRUNCATE')
        OR has_any_column_privilege(dbrole, ('public.' || tablename)::regclass, 'INSERT,UPDATE');`)
    expect(rights).toBe('')
    const admin = db.member({ role: 'ADMIN' })
    for (const actor of [undefined, db.member(), admin]) {
      expect(() => db.sql(browser('SELECT recipient_phone FROM public.orders;', actor))).toThrow(/42501/)
    }
  })
})

describe('[FR-028][BR-012][INT-ADM-06] 系統設定初始化', () => {
  it('[FR-028][BR-012][INT-ADM-06] 預設僅一列且以 72／72／336 小時計算期限', () => {
    expect(db.sql('SELECT ship_deadline_hours, confirm_deadline_hours, review_deadline_hours FROM public.system_settings;'))
      .toBe('72|72|336')
    expect(() => db.sql(`INSERT INTO public.system_settings(id)
      VALUES ('00000000-0000-4000-8000-000000000002');`)).toThrow(/23514/)
  })
})
