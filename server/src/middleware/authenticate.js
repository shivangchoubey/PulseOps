import jwt from 'jsonwebtoken';
import { HttpError } from '../utils/httpError.js';

export function authenticate(config) {
  return (req, _res, next) => {
    const authorization = req.get('authorization');
    const match = authorization?.match(/^Bearer ([^\s]+)$/i);
    if (!match) return next(new HttpError(401, 'UNAUTHENTICATED', 'A valid bearer token is required.'));

    try {
      const payload = jwt.verify(match[1], config.JWT_SECRET, { algorithms: ['HS256'] });
      if (typeof payload !== 'object' || typeof payload.sub !== 'string') {
        throw new Error('Invalid token subject');
      }
      req.userId = payload.sub;
      return next();
    } catch {
      return next(new HttpError(401, 'UNAUTHENTICATED', 'A valid bearer token is required.'));
    }
  };
}
