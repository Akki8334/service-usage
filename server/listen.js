export function listenLocal(app, { preferredPort, logMessage }) {
  const start = (port) => new Promise((resolve, reject) => {
    const server = app.listen(port, '127.0.0.1');
    server.once('listening', () => {
      const activePort = server.address().port;
      console.log(logMessage(activePort));
      resolve(server);
    });
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE' && !process.env.PORT && port < preferredPort + 20) {
        start(port + 1).then(resolve, reject);
      } else {
        reject(error);
      }
    });
  });
  return start(preferredPort);
}
