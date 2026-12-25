import { getCurrentUser, loginUser, registerUser } from '../services/authService.js';
import { loginSchema, registerSchema } from '../validators/authValidator.js';

export function authController(config) {
  return {
    register: async (req, res) => {
      const input = registerSchema.parse(req.body);
      const result = await registerUser(input, config);
      res.status(201).json(result);
    },
    login: async (req, res) => {
      const input = loginSchema.parse(req.body);
      const result = await loginUser(input, config);
      res.status(200).json(result);
    },
    me: async (req, res) => {
      const user = await getCurrentUser(req.userId);
      res.status(200).json({ user });
    },
  };
}
