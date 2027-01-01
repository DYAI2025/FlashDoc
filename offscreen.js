// A hidden page without content. The worker cannot make a blob address, this
// page can. It holds a file until Chrome has saved it, then it is closed.
// The file comes from the worker itself, not as a message to all pages.
navigator.serviceWorker.addEventListener('message', ({ data, ports }) => {
  if (data instanceof Blob) ports[0].postMessage(URL.createObjectURL(data));
  else URL.revokeObjectURL(data);
});
navigator.serviceWorker.startMessages();
