// Loading a web address for a snippet ({urlload}, {urlsend}) or a linked shared library.
// Electron's net.fetch would send the dashboard's cookies; Node's fetch sends none.
/** @param {{ url: string, method?: string, headers?: Record<string, string>, body?: any }} request */
export async function fetchUrl({ url, method = 'GET', headers = {}, body }) {
  if (!/^https?:\/\//i.test(url)) throw new Error('Only http and https addresses can be loaded');
  const res = await fetch(url, { method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : body, redirect: 'follow' });
  return { body: await res.text(), status: res.status };
}
