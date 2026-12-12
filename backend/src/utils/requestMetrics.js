const requests = new Map();
let totalRequests = 0;
let totalResponseTimeMs = 0;

export const recordRequestMetric = ({ method, route, statusCode, responseTimeMs }) => {
  const key = `${method} ${route} ${statusCode}`;
  const current = requests.get(key) || { method, route, statusCode, count: 0, responseTimeMs: 0 };
  current.count += 1;
  current.responseTimeMs += responseTimeMs;
  requests.set(key, current);
  totalRequests += 1;
  totalResponseTimeMs += responseTimeMs;
};

export const getRequestMetrics = () => ({
  totalRequests,
  totalResponseTimeMs,
  routes: [...requests.values()].map((metric) => ({ ...metric }))
});

export const getPrometheusMetrics = () => {
  const lines = [
    '# HELP pollwave_http_requests_total Total completed HTTP requests.',
    '# TYPE pollwave_http_requests_total counter'
  ];

  for (const { method, route, statusCode, count } of requests.values()) {
    const safeRoute = route.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
    lines.push(`pollwave_http_requests_total{method="${method}",route="${safeRoute}",status_code="${statusCode}"} ${count}`);
  }

  lines.push(
    '# HELP pollwave_http_response_time_ms_sum Total HTTP response time in milliseconds.',
    '# TYPE pollwave_http_response_time_ms_sum counter',
    `pollwave_http_response_time_ms_sum ${totalResponseTimeMs}`
  );
  return `${lines.join('\n')}\n`;
};
