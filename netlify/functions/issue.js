import { handle } from '../../server/api.js';
export const handler = event => handle('issue', event);
