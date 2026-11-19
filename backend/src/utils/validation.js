import { z, ZodError } from 'zod';
import { badRequest } from './errors.js';

export function validate(schema, input) {
  try {
    return schema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      throw badRequest('Validation failed', z.flattenError(error));
    }
    throw error;
  }
}

