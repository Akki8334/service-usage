import { handleApiRequest } from '../server/api-handler.js';
export default (req, res) => handleApiRequest('insights', req, res);
