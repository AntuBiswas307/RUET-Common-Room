import { describe, it, expect, vi } from 'vitest';
import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { validateRequest } from '../src/middleware/validateRequest';
import { errorHandler, AppError } from '../src/middleware/errorHandler';
import { requireRole, AuthRequest } from '../src/middleware/auth';
import { IUser } from '../src/models/User';

describe('Middleware Unit Tests', () => {
  describe('validateRequest', () => {
    const testSchema = z.object({
      title: z.string().min(3),
    });

    it('should call next() when body conforms to schema', async () => {
      const req = { body: { title: 'Valid Title' } } as Request;
      const res = {} as Response;
      const next = vi.fn();

      const middleware = validateRequest(testSchema);
      await middleware(req, res, next);

      expect(next).toHaveBeenCalledWith();
    });

    it('should return 400 with VALIDATION_ERROR when schema fails', async () => {
      const req = { body: { title: 'ab' } } as Request;
      const res = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      } as unknown as Response;
      const next = vi.fn();

      const middleware = validateRequest(testSchema);
      await middleware(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            code: 'VALIDATION_ERROR',
          }),
        })
      );
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('errorHandler', () => {
    it('should handle AppError with custom status code', () => {
      const err = new AppError('Resource not found', 404, 'NOT_FOUND');
      const req = {} as Request;
      const res = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      } as unknown as Response;
      const next = vi.fn();

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: expect.objectContaining({
          code: 'NOT_FOUND',
          message: 'Resource not found',
        }),
      });
    });

    it('should handle Mongoose CastError as 400 INVALID_ID', () => {
      const err = { name: 'CastError', path: '_id' };
      const req = {} as Request;
      const res = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      } as unknown as Response;
      const next = vi.fn();

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: expect.objectContaining({
          code: 'INVALID_ID',
        }),
      });
    });

    it('should handle Mongo duplicate key error (code 11000) as 409', () => {
      const err = { code: 11000, keyPattern: { email: 1 } };
      const req = {} as Request;
      const res = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      } as unknown as Response;
      const next = vi.fn();

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: expect.objectContaining({
          code: 'DUPLICATE_KEY_ERROR',
        }),
      });
    });
  });

  describe('requireRole', () => {
    it('should allow user with matching role to proceed', () => {
      const req = {
        user: { role: 'superadmin' } as IUser,
      } as AuthRequest;
      const res = {} as Response;
      const next = vi.fn();

      const middleware = requireRole('superadmin');
      middleware(req, res, next);

      expect(next).toHaveBeenCalledWith();
    });

    it('should return 403 Forbidden for user with standard student role', () => {
      const req = {
        user: { role: 'student' } as IUser,
      } as AuthRequest;
      const res = {} as Response;
      const next = vi.fn();

      const middleware = requireRole('superadmin');
      middleware(req, res, next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 403,
          code: 'FORBIDDEN',
        })
      );
    });
  });
});
