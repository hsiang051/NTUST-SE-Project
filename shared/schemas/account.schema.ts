import { z } from 'zod'

// Account input shapes for the initial test baseline. Validation rules are pending.
export const PasswordSchema = z.string()
export const NicknameSchema = z.string()

export const RegisterSchema = z.object({
  email: z.string(),
  password: PasswordSchema,
  nickname: NicknameSchema,
})

export const UpdateProfileSchema = z.object({
  nickname: NicknameSchema,
})
