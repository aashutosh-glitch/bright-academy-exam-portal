import { z, ZodError } from 'zod/v3';
import { badRequest } from './errors.js';

export function validate(schema, input) {
  try {
    return schema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      throw badRequest('Validation failed', error.flatten());
    }
    throw error;
  }
}

