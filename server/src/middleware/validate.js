import { AppError } from '../errors/app-error.js';

export function validate(source, schema) {
  return (request, response, next) => {
    const result = schema.safeParse(request[source]);
    if (!result.success) {
      const details = result.error.issues.map(({ path, message }) => ({
        field: [source, ...path].join('.'), message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid request data.', details));
    }

    response.locals[source] = result.data;
    return next();
  };
}
