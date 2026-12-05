import { handleApiRequest } from '../server/api-handler.js';
export default (req, res) => handleApiRequest('health', req, res);
