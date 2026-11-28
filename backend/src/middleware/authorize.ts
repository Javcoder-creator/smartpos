import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { Role, Permission } from '../database/models';

const PERM_CACHE_TTL_MS = 30 * 1000;
const rolePermCache = new Map<string, { perms: Set<string>; expiresAt: number }>();

export const clearPermissionCache = (): void => {
  rolePermCache.clear();
};

export const authorize = (...allowedRoles: string[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError('Unauthorized', 401));
    }

    if (req.user.role === 'super_admin') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(`Forbidden. Role '${req.user.role}' does not have access to this resource.`, 403)
      );
    }

    next();
  };
};

export const requirePermission = (permissionSlug: string) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        return next(new AppError('Unauthorized', 401));
      }

      // super_admin and business_owner have all permissions
      if (req.user.role === 'super_admin' || req.user.role === 'business_owner') {
        return next();
      }

      const roleSlug = req.user.role;
      const now = Date.now();
      let cached = rolePermCache.get(roleSlug);

      if (!cached || now >= cached.expiresAt) {
        const role = await Role.findOne({
          where: { slug: roleSlug },
          include: [
            {
              model: Permission,
              as: 'permissions',
              attributes: ['slug'],
              through: { attributes: [] },
            },
          ],
        });

        const permSlugs = new Set<string>(
          ((role as any)?.permissions || []).map((p: any) => String(p.slug))
        );
        cached = { perms: permSlugs, expiresAt: now + PERM_CACHE_TTL_MS };
        rolePermCache.set(roleSlug, cached);
      }

      if (!cached.perms.has(permissionSlug)) {
        return next(
          new AppError(`Forbidden: Missing required permission '${permissionSlug}'`, 403)
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};
