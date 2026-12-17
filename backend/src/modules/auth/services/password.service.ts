import argon2 from 'argon2';

export class PasswordService {
  public async hashPassword(plainPassword: string): Promise<string> {
    return argon2.hash(plainPassword, {
      type: argon2.argon2id,
      memoryCost: 65536, // 64 MiB
      timeCost: 3,
      parallelism: 1,
    });
  }

  public async verifyPassword(hash: string, plainPassword: string): Promise<boolean> {
    if (!hash || !plainPassword) {
      return false;
    }
    try {
      return await argon2.verify(hash, plainPassword);
    } catch {
      return false;
    }
  }
}

export const passwordService = new PasswordService();
