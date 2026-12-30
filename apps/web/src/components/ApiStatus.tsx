import { useEffect, useState } from 'react';
import { checkApiHealth } from '../app/health';

type Status = 'checking' | 'ready' | 'unavailable';

export function ApiStatus() {
  const [status, setStatus] = useState<Status>('checking');

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    checkApiHealth(controller.signal)
      .then((healthy) => setStatus(healthy ? 'ready' : 'unavailable'))
      .catch(() => setStatus('unavailable'))
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  const label = status === 'ready' ? 'API connected' : status === 'checking' ? 'Checking API' : 'API unavailable';
  return <div className={`api-status api-status--${status}`} role="status" aria-live="polite"><i />{label}</div>;
}
