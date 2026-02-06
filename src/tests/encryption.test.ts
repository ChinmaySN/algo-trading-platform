import { describe, it, expect } from 'vitest';
import { encrypt, decrypt } from '../infra/crypto/encryption';

describe('Encryption', () => {
  describe('encrypt() and decrypt()', () => {
    it('should encrypt and decrypt a string successfully', () => {
      const plaintext = 'my-secret-api-key';

      const encrypted = encrypt(plaintext);
      expect(encrypted).toBeDefined();
      expect(encrypted).not.toBe(plaintext);
      expect(typeof encrypted).toBe('string');

      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('should produce different ciphertext for same plaintext (due to random IV)', () => {
      const plaintext = 'same-plaintext';

      const encrypted1 = encrypt(plaintext);
      const encrypted2 = encrypt(plaintext);

      // Ciphertexts should be different due to random IV and salt
      expect(encrypted1).not.toBe(encrypted2);

      // But both should decrypt to same plaintext
      expect(decrypt(encrypted1)).toBe(plaintext);
      expect(decrypt(encrypted2)).toBe(plaintext);
    });

    it('should handle empty string', () => {
      const plaintext = '';
      const encrypted = encrypt(plaintext);
      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('should handle special characters', () => {
      const plaintext = '!@#$%^&*()_+-={}[]|:";\'<>?,./';
      const encrypted = encrypt(plaintext);
      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('should handle unicode characters', () => {
      const plaintext = 'Hello 世界 🌍 मुद्रा';
      const encrypted = encrypt(plaintext);
      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('should handle long strings', () => {
      const plaintext = 'a'.repeat(10000);
      const encrypted = encrypt(plaintext);
      const decrypted = decrypt(encrypted);
      expect(decrypted).toBe(plaintext);
    });

    it('should throw error when decrypting invalid data', () => {
      const invalid = 'not-valid-encrypted-data';

      expect(() => decrypt(invalid)).toThrow();
    });

    it('should throw error when decrypting tampered data', () => {
      const plaintext = 'secret';
      const encrypted = encrypt(plaintext);

      // Tamper with the encrypted string
      const tampered = encrypted.slice(0, -5) + 'XXXXX';

      expect(() => decrypt(tampered)).toThrow();
    });

    it('should work with API credentials format', () => {
      const credentials = {
        apiKey: 'ak_test_1234567890abcdef',
        apiSecret: 'sk_test_0987654321fedcba',
        totpSeed: 'JBSWY3DPEHPK3PXP',
      };

      const encryptedKey = encrypt(credentials.apiKey);
      const encryptedSecret = encrypt(credentials.apiSecret);
      const encryptedSeed = encrypt(credentials.totpSeed);

      expect(decrypt(encryptedKey)).toBe(credentials.apiKey);
      expect(decrypt(encryptedSecret)).toBe(credentials.apiSecret);
      expect(decrypt(encryptedSeed)).toBe(credentials.totpSeed);
    });
  });
});
