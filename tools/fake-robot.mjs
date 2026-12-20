/** Simulierter Roboter mit derselben Schnittstelle wie die Firmware. */
export function createFakeRobot() {
  const status = {
    firmwareVersion: '0.1.0',
    freeHeapBytes: 150_000,
    angles: Array(8).fill(null),
    currentCommand: '',
    currentFace: 'rest',
    networkConnected: false,
    apIP: '192.168.4.1',
  };

  return function handle(req, res) {
    const isStatus = req.method === 'GET' && req.url === '/api/status';
    const body = isStatus ? status : { error: { code: 'NOT_FOUND', message: 'Nicht gefunden' } };
    res.writeHead(isStatus ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
}
