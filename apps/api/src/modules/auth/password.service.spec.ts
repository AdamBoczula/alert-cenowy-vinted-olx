import {
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
} from '@alert-cenowy/shared';
import { PasswordService } from './password.service';

describe('PasswordService', () => {
  let service: PasswordService;

  beforeEach(() => {
    service = new PasswordService();
  });

  it('produces unique argon2id hashes for identical passwords without plaintext', async () => {
    const password = 'BezpieczneHaslo123';
    const hashA = await service.hash(password);
    const hashB = await service.hash(password);

    expect(hashA).toMatch(/^\$argon2id\$/);
    expect(hashB).toMatch(/^\$argon2id\$/);
    expect(hashA).not.toBe(hashB);
    expect(hashA).not.toContain(password);
    expect(hashB).not.toContain(password);
  });

  it('verifies matching and non-matching passwords', async () => {
    const hash = await service.hash('CorrectHorseBatteryStaple');

    await expect(
      service.verify(hash, 'CorrectHorseBatteryStaple'),
    ).resolves.toBe(true);
    await expect(service.verify(hash, 'WrongPassword')).resolves.toBe(false);
    await expect(service.verify('not-a-valid-hash', 'anything')).resolves.toBe(
      false,
    );
  });

  it('handles min (8) and max (128) length passwords without truncating', async () => {
    const minPassword = 'a'.repeat(AUTH_PASSWORD_MIN_LENGTH);
    const minHash = await service.hash(minPassword);
    await expect(service.verify(minHash, minPassword)).resolves.toBe(true);
    await expect(service.verify(minHash, `${minPassword}x`)).resolves.toBe(
      false,
    );

    const maxPassword = 'z'.repeat(AUTH_PASSWORD_MAX_LENGTH - 1) + 'A';
    const differentLastChar = 'z'.repeat(AUTH_PASSWORD_MAX_LENGTH - 1) + 'B';
    const maxHash = await service.hash(maxPassword);

    await expect(service.verify(maxHash, maxPassword)).resolves.toBe(true);
    await expect(service.verify(maxHash, differentLastChar)).resolves.toBe(
      false,
    );
  });

  it('returns false from verifyDummy while keeping the cached dummy hash valid', async () => {
    await expect(service.verifyDummy('AnyPassword123')).resolves.toBe(false);
    await expect(service.verifyDummy('AnotherPassword456')).resolves.toBe(
      false,
    );
  });

  it('clears cached dummyHashPromise when initial hash generation fails and retries next time', async () => {
    const originalHash = service.hash.bind(service);
    const hashSpy = jest
      .spyOn(service, 'hash')
      .mockRejectedValueOnce(new Error('transient argon2 failure'))
      .mockImplementation((password) => originalHash(password));

    await expect(service.verifyDummy('FirstAttempt123')).rejects.toThrow(
      'transient argon2 failure',
    );
    await expect(service.verifyDummy('SecondAttempt123')).resolves.toBe(false);
    expect(hashSpy).toHaveBeenCalledTimes(2);
  });
});
