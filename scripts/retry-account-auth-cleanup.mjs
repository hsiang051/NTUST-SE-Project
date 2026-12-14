import { createClient } from '@supabase/supabase-js'
import {
  deleteAuthIdentity,
  isAccountDataDeleted,
  retryDeletedAccountAuth,
} from '../server/modules/account/account-auth-cleanup.ts'

async function run() {
  const [userId, ...extra] = process.argv.slice(2)
  if (!userId || extra.length) {
    console.error('用法：pnpm account:retry-auth-cleanup <使用者 UUID>')
    return 1
  }

  const url = URL.parse(process.env.NUXT_PUBLIC_SUPABASE_URL ?? '')
  const key = process.env.NUXT_SUPABASE_SECRET_KEY?.trim()
  if (url?.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    || url.username || url.password || !key) {
    console.error('請在本機環境設定 Supabase URL 與 Service Role Key。')
    return 1
  }

  const client = createClient(url.origin, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  })
  try {
    await retryDeletedAccountAuth(userId, {
      isAccountDataDeleted: id => isAccountDataDeleted(client, id),
    }, {
      deleteAuthUser: id => deleteAuthIdentity(client, id),
    })
    console.log('Auth 憑證已清理。')
    return 0
  }
  catch (error) {
    if (error?.code === 'VALIDATION_ERROR' || error?.code === 'CONFLICT') {
      console.error(error.message)
    }
    else {
      console.error('Auth 清理未完成，請檢查本機 Supabase 後重試。')
    }
    return 1
  }
}

process.exitCode = await run()
