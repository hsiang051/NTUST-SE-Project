/**
 * Static migration prerequisites. The live INT cases separately verify database behavior.
 * [FR-017][FR-018][NFR-005][INT-AFS-03] Disputes and reviews must enable RLS.
 * [FR-019][BR-009][INT-AFS-02] The migration must declare review uniqueness and immutability.
 * [FR-019][BR-009][INT-AFS-01] The review RPC must maintain the persisted PostgreSQL average.
 * [FR-017][FR-018][FR-019][NFR-005][INT-AFS-02][INT-AFS-03] Public roles must lack RPC write grants.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function migration(name: string) {
  return readFileSync(new URL(`../../../supabase/migrations/${name}`, import.meta.url), 'utf8')
}

const schemaMigration = '0008_disputes_and_reviews.sql'
const rpcMigration = '0009_after_sales_rpcs.sql'

describe('[FR-017][FR-018][FR-019][NFR-005][INT-AFS-03] static migration prerequisites', () => {
  it('[FR-017][FR-018][NFR-005][INT-AFS-03] declares both RLS tables and the public review projection', () => {
    const schema = migration(schemaMigration)
    for (const table of ['disputes', 'reviews']) {
      expect(schema).toMatch(new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY`, 'i'))
    }
    expect(schema).toMatch(/CREATE VIEW public\.public_reviews\b/i)
    expect(schema).toMatch(/GRANT SELECT ON public\.public_reviews TO anon, authenticated/i)
  })

  it('[FR-019][BR-009][INT-AFS-02] declares order-and-reviewer uniqueness and an immutable-review trigger', () => {
    const schema = migration(schemaMigration)
    expect(schema).toMatch(/UNIQUE\s*\(\s*order_id\s*,\s*reviewer_id\s*\)/i)
    expect(schema).toMatch(/CREATE TRIGGER trg_reviews_immutable\s+BEFORE UPDATE OR DELETE ON public\.reviews/i)
  })

  it('[FR-019][BR-009][INT-AFS-01] calculates and persists the average inside the review RPC', () => {
    const functions = migration(rpcMigration)
    const review = functions.match(/CREATE\s+(?:OR REPLACE\s+)?FUNCTION\s+public\.submit_review_atomic\b[\s\S]*?\$\$([\s\S]*?)\$\$;/i)
    expect(review?.[1]).toBeDefined()
    expect(review?.[1]).toMatch(/ROUND\s*\(\s*AVG\s*\([^)]*\)\s*::\s*numeric\s*,\s*1\s*\)/i)
    expect(review?.[1]).toMatch(/UPDATE public\.users\s+SET average_rating\s*=/i)
  })

  it.each([
    'create_dispute_atomic',
    'respond_dispute_atomic',
    'adjudicate_dispute_atomic',
    'submit_review_atomic',
  ])('[FR-017][FR-018][FR-019][NFR-005][INT-AFS-02][INT-AFS-03] restricts calls to %s to the service role', (rpc) => {
    const functions = migration(rpcMigration)
    expect(functions).toMatch(new RegExp(`REVOKE EXECUTE ON FUNCTION public\\.${rpc}\\([^)]*\\)\\s+FROM PUBLIC, anon, authenticated`, 'i'))
    expect(functions).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${rpc}\\([^)]*\\)\\s+TO service_role`, 'i'))
  })
})
