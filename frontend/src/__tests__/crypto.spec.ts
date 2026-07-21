import { describe, it, expect } from 'vitest'
import { sha256Fallback, makePwdRecord, verifyPassword } from '@/services/crypto'

describe('crypto', () => {
  it('sha256Fallback correspond au vecteur de test officiel', () => {
    expect(sha256Fallback('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
    expect(sha256Fallback('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )
  })

  it('crée et vérifie un mot de passe haché avec sel', async () => {
    const rec = await makePwdRecord('monSecret123')
    expect(rec.hash).toHaveLength(64)
    expect(rec.salt).toHaveLength(32)
    expect(await verifyPassword('monSecret123', rec)).toBe(true)
    expect(await verifyPassword('mauvais', rec)).toBe(false)
  })
})
