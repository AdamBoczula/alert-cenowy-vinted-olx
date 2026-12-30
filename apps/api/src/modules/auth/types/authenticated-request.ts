import type { Request } from 'express';
import type { AuthUser } from '@alert-cenowy/shared';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}
