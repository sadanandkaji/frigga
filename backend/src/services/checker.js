import axios from 'axios';

export async function checkUrl(url, { timeoutMs = 10000 } = {}) {
  const startTime = Date.now();
  let error = null;
  let isUp = false;
  let statusCode = null;

  try {
    const response = await axios.get(url, {
      timeout: timeoutMs,
      maxRedirects: 5,
      validateStatus: () => true,
      headers: {
        'User-Agent': 'PulseWatch/1.0',
      },
    });
    statusCode = response.status;
    isUp = response.status >= 200 && response.status < 400;
  } catch (err) {
    // Network errors or timeouts
    if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
      error = 'Timeout';
    } else if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
      error = 'DNS lookup failed';
    } else if (err.code === 'ECONNREFUSED') {
      error = 'Connection refused';
    } else {
      error = err.message || 'Request failed';
    }
    statusCode = null;
    isUp = false;
  }

  const responseTimeMs = Date.now() - startTime;
  return { isUp, statusCode, responseTimeMs, error };
}