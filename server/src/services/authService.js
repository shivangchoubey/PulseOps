import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';

const BCRYPT_ROUNDS = 12;
const TOKEN_TTL = '1d';

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function createToken(user, secret) {
  return jwt.sign({}, secret, {
    subject: user._id.toString(),
    expiresIn: TOKEN_TTL,
    algorithm: 'HS256',
  });
}

export async function registerUser(input, config) {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  try {
    const user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
    });
    return { token: createToken(user, config.JWT_SECRET), user: publicUser(user) };
  } catch (error) {
    if (error?.code === 11000) {
      if (error.keyPattern?.email) {
        throw new HttpError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists.');
      }
    }
    throw error;
  }
}

export async function loginUser(input, config) {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  const passwordMatches = user ? await bcrypt.compare(input.password, user.passwordHash) : false;
  if (!passwordMatches) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  return { token: createToken(user, config.JWT_SECRET), user: publicUser(user) };
}

export async function getCurrentUser(userId) {
  const user = await User.findById(userId).select('-passwordHash');
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  return publicUser(user);
}
