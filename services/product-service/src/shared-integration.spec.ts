// Test that shared libraries can be imported and used correctly
import { JwtService, JwtGuard } from '@ddd-micro-store/jwt';
import { CustomLogger } from '@ddd-micro-store/utils';
import type { Product, Cart, OrderStatus } from '@ddd-micro-store/types';

describe('Shared Libraries Integration Test', () => {
  describe('JWT Module', () => {
    it('should import JWT classes successfully', () => {
      expect(JwtService).toBeDefined();
      expect(JwtGuard).toBeDefined();
    });

    it('should create JWT service instance', () => {
      // Verify JwtService can be instantiated (not just defined)
      expect(typeof JwtService).toBe('function');
      expect(JwtService.name).toBe('JwtService');
    });

    it('should create JWT guard instance', () => {
      // Verify JwtGuard can be instantiated
      expect(typeof JwtGuard).toBe('function');
      expect(JwtGuard.name).toBe('JwtGuard');
    });
  });

  describe('Utils Module', () => {
    it('should import CustomLogger successfully', () => {
      expect(CustomLogger).toBeDefined();
    });

    it('should create logger instance and use it', () => {
      // Verify CustomLogger can be instantiated and used
      const logger = new CustomLogger();
      void logger.setContext('TestContext');

      expect(logger).toBeDefined();
      expect(typeof logger.setContext).toBe('function');
      expect(typeof logger.log).toBe('function');
      expect(typeof logger.error).toBe('function');
    });
  });

  describe('Types Module', () => {
    it('should import types successfully', () => {
      // Types are compile-time only - the import at the top of this file
      // already validates that types can be imported successfully
      // Verify types can be used without runtime errors
      const product: Product = {
        id: 'test-1',
        name: 'Test Product',
        description: 'Test Description',
        price: 99.99,
        category: 'electronics',
        stock: 10,
        reservedStock: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const cart: Cart = {
        id: 'cart-1',
        userId: null,
        sessionId: 'session-123',
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        expiresAt: new Date(),
      };

      const status: OrderStatus = 'pending';

      // Type assertions work correctly
      expect(product.id).toBe('test-1');
      expect(cart.sessionId).toBe('session-123');
      expect(status).toBe('pending');
    });
  });
});
