import { handle } from '../../server/api.js';
export const handler = event => handle('challenge', event);
