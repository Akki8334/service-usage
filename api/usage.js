import { handleApiRequest } from '../server/api-handler.js';
export default (req, res) => handleApiRequest('usage', req, res);
