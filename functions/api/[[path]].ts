import type { Env } from '../../server/db'
import { handleApi } from '../../server/app'

export const onRequest: PagesFunction<Env> = (context) => handleApi(context.request, context.env)
