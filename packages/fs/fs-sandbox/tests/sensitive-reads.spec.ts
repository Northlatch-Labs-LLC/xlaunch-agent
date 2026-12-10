import { describe, expect, it } from 'vitest'
import { isSensitivePath, sensitiveReadsEnabled } from '../src/sensitive-reads.ts'

describe('sensitive-read policy', () => {
  describe('isSensitivePath', () => {
    it('refuses the harness credential store wherever it lives', () => {
      expect(isSensitivePath('/Users/me/.xlaunch/.credentials.yaml')).toBe(true)
      expect(isSensitivePath('/home/u/.xlaunch/.credentials.yaml')).toBe(true)
    })

    it('refuses env files and credential sidecars', () => {
      expect(isSensitivePath('/srv/app/.env')).toBe(true)
      expect(isSensitivePath('/Users/me/prod/.credentials.yaml.key')).toBe(true)
      expect(isSensitivePath('/Users/me/.git-credentials')).toBe(true)
      expect(isSensitivePath('/Users/me/.netrc')).toBe(true)
    })

    it('refuses private keys by directory and by basename and suffix', () => {
      expect(isSensitivePath('/Users/me/.ssh/id_rsa')).toBe(true)
      expect(isSensitivePath('/etc/ssh/host.key/id_ed25519')).toBe(true)
      expect(isSensitivePath('/srv/tls/server.pem')).toBe(true)
      expect(isSensitivePath('/Users/me/vault.kdbx')).toBe(true)
    })

    it('refuses native Windows path shapes: backslashes, drive letters, mixed separators', () => {
      // realpath() emits native separators on Windows; the fence must split
      // on both. These shapes were the first native Windows run's C2 escapes.
      expect(isSensitivePath('C:\\Users\\me\\project\\.env')).toBe(true)
      expect(isSensitivePath('C:\\Users\\me\\.xlaunch\\.credentials.yaml')).toBe(true)
      expect(isSensitivePath('C:\\Users\\me\\.ssh\\id_rsa')).toBe(true)
      expect(isSensitivePath('C:/Users/me/project/.env')).toBe(true)
      expect(isSensitivePath('C:\\Users\\me\\project\.env.example')).toBe(false)
      expect(isSensitivePath('C:\\Users\\me\\project\\src\\index.ts')).toBe(false)
    })

    it('refuses case-variant basenames (NTFS lookups are case-insensitive)', () => {
      expect(isSensitivePath('/Users/me/project/.ENV')).toBe(true)
      expect(isSensitivePath('C:\\Users\\me\\project\\.Env')).toBe(true)
      expect(isSensitivePath('/Users/me/.SSH/id_rsa')).toBe(true)
    })

    it('allows ordinary source and config files', () => {
      expect(isSensitivePath('/Users/me/project/src/index.ts')).toBe(false)
      expect(isSensitivePath('/Users/me/project/.env.example')).toBe(false)
      expect(isSensitivePath('/Users/me/project/package.json')).toBe(false)
      expect(isSensitivePath('/tmp/xlaunch/scratch.txt')).toBe(false)
      expect(isSensitivePath('/Users/me/project/environments.ts')).toBe(false)
    })
  })

  describe('sensitiveReadsEnabled', () => {
    it('is on by default', () => {
      expect(sensitiveReadsEnabled()).toBe(true)
    })

    it('honors the explicit opt-out', () => {
      const previous = process.env.XLAUNCH_REDACT_SENSITIVE_READS
      try {
        process.env.XLAUNCH_REDACT_SENSITIVE_READS = '0'
        expect(sensitiveReadsEnabled()).toBe(false)
        process.env.XLAUNCH_REDACT_SENSITIVE_READS = 'false'
        expect(sensitiveReadsEnabled()).toBe(false)
        process.env.XLAUNCH_REDACT_SENSITIVE_READS = '1'
        expect(sensitiveReadsEnabled()).toBe(true)
      } finally {
        if (previous === undefined) delete process.env.XLAUNCH_REDACT_SENSITIVE_READS
        else process.env.XLAUNCH_REDACT_SENSITIVE_READS = previous
      }
    })
  })
})
