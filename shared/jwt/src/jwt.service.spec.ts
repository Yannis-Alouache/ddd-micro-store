import { JwtService } from './jwt.service';
import { JwtService as NestJwtService } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';

describe('JwtService - Business Logic', () => {
  let service: JwtService;
  let nestJwtService: NestJwtService;

  beforeAll(() => {
    nestJwtService = new NestJwtService({
      secret: 'test-secret',
      signOptions: { expiresIn: '1h' },
    });
    service = new JwtService(nestJwtService);
  });

  describe('Generate Token', () => {
    it('for a user with roles', () => {
      const userId = 'user-123';
      const roles = ['USER'];

      const token = service.generateToken(userId, roles);

      expect(token).toBeDefined();
      expect(token.length).toBeGreaterThan(0);
    });

    it('for an admin with multiple roles', () => {
      const userId = 'admin-456';
      const roles = ['USER', 'ADMIN'];

      const token = service.generateToken(userId, roles);

      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
    });
  });

  describe('Validate Token', () => {
    it('return user with roles when token is valid', () => {
      const userId = 'user-789';
      const roles = ['USER'];
      const token = service.generateToken(userId, roles);

      const payload = service.validateToken(token);

      expect(payload).toBeDefined();
      expect(payload.userId).toBe(userId);
      expect(payload.roles).toEqual(roles);
    });

    it('throw UnauthorizedException when token is invalid', () => {
      const invalidToken = 'invalid.token.here';

      expect(() => service.validateToken(invalidToken)).toThrow(UnauthorizedException);
      expect(() => service.validateToken(invalidToken)).toThrow('Invalid token');
    });

    it('throw UnauthorizedException when token is expired', () => {
      const expiredJwtService = new NestJwtService({
        secret: 'test-secret',
        signOptions: { expiresIn: '-1h' },
      });
      const expiredService = new JwtService(expiredJwtService);
      const expiredToken = expiredService.generateToken('user-123', ['USER']);

      expect(() => service.validateToken(expiredToken)).toThrow(UnauthorizedException);
      expect(() => service.validateToken(expiredToken)).toThrow('Invalid token');
    });
  });

  describe('Extract Token', () => {
    it('valid Authorization header', () => {
      const userId = 'user-999';
      const token = service.generateToken(userId, ['USER']);
      const authHeader = `Bearer ${token}`;

      const extracted = service.extractTokenFromHeader(authHeader);

      expect(extracted).toBe(token);
    });

    it('return null for malformed header', () => {
      const extracted = service.extractTokenFromHeader('InvalidFormat token');

      expect(extracted).toBeNull();
    });
  });
});
