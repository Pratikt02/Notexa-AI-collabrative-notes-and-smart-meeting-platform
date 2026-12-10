import { ApiError } from '../utils/ApiError.js'

export const validate = schemas => (req, _res, next) => {
  for (const key of ['body', 'params', 'query']) {
    if (!schemas[key]) continue
    const parsed = schemas[key].safeParse(req[key])
    if (!parsed.success) return next(new ApiError(400, parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; '), 'VALIDATION_ERROR'))
    if (key === 'body') req.body = parsed.data
    else if (key === 'params') req.params = parsed.data
  }
  next()
}
