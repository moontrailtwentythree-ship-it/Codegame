import { handleApiRequest } from '../lib/router.js';

export default async function handler(req, res) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers.host || 'localhost';
  const urlObj = new URL(req.url, `${proto}://${host}`);
  return handleApiRequest(req, res, urlObj);
}
