import { handleApiRequest } from '../../lib/router.js';

// Netlify Functions v2 Web-Standard Handler (Zero npm dependencies required)
export default async (request) => {
  const reqUrl = new URL(request.url);
  // Normalize /.netlify/functions/api/... back to /api/...
  const cleanPath = reqUrl.pathname.replace(/^\/\.netlify\/functions\/api/, '/api');
  const urlObj = new URL(cleanPath + reqUrl.search, reqUrl.origin);

  let parsedBody = {};
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    try {
      const raw = await request.text();
      parsedBody = raw ? JSON.parse(raw) : {};
    } catch (_) {
      parsedBody = {};
    }
  }

  const headersObj = {};
  request.headers.forEach((v, k) => { headersObj[k.toLowerCase()] = v; });

  let statusCode = 200;
  let respHeaders = { 'Content-Type': 'application/json; charset=utf-8' };
  let respBody = '';

  const fakeReq = {
    method: request.method,
    headers: headersObj,
    body: parsedBody
  };

  const fakeRes = {
    writeHead(code, hdrs) {
      statusCode = code;
      if (hdrs) respHeaders = { ...respHeaders, ...hdrs };
    },
    end(chunk) {
      if (chunk) respBody += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    }
  };

  await handleApiRequest(fakeReq, fakeRes, urlObj);
  return new Response(respBody, { status: statusCode, headers: respHeaders });
};

export const config = {
  path: '/api/*'
};

