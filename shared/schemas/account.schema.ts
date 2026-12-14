import { z } from 'zod'
import {
  NICKNAME_MAX_LENGTH,
  PASSWORD_DIGIT,
  PASSWORD_LETTER,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
} from '../constants/account'

export const PasswordSchema = z.string()
  .min(PASSWORD_MIN_LENGTH, `密碼長度至少須為 ${PASSWORD_MIN_LENGTH} 個字元`)
  .refine(password => new TextEncoder().encode(password).byteLength <= PASSWORD_MAX_BYTES, {
    message: `密碼長度不可超過 ${PASSWORD_MAX_BYTES} 個 UTF-8 位元組`,
  })
  .regex(PASSWORD_LETTER, '密碼須包含至少一個英文字母')
  .regex(PASSWORD_DIGIT, '密碼須包含至少一個數字')

export const NicknameSchema = z.string()
  .trim()
  .min(1, '暱稱不可為空')
  .max(NICKNAME_MAX_LENGTH, `暱稱不可超過 ${NICKNAME_MAX_LENGTH} 字`)

export const RegisterSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Email 格式不正確').max(254)),
  password: PasswordSchema,
  nickname: NicknameSchema,
})

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Email 格式不正確')),
  password: z.string().min(1, '請輸入密碼'),
})

export const VerifyEmailSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/, '驗證連結無效'),
})

// Reject attempts to update email or role instead of silently stripping those keys.
export const UpdateProfileSchema = z.strictObject({
  nickname: NicknameSchema,
})

export const ChangePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1, '請輸入目前密碼'),
  newPassword: PasswordSchema,
})

export const DeleteAccountSchema = z.strictObject({
  currentPassword: z.string().min(1, '請輸入目前密碼以確認刪除帳號'),
})
