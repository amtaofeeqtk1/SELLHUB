export async function checkApiHealth(signal: AbortSignal): Promise<boolean> {
  const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:4000';
  const response = await fetch(new URL('/health', baseUrl), {
    method: 'GET',
    headers: { accept: 'application/json' },
    credentials: 'omit',
    signal,
  });
  if (!response.ok) return false;
  const payload: unknown = await response.json();
  return typeof payload === 'object' && payload !== null && 'status' in payload && payload.status === 'ok';
}
