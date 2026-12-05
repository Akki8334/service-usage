import { handleApiRequest } from '../server/api-handler.js';
export default (req, res) => handleApiRequest('summary', req, res);
