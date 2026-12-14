// Bright Academy frontend runtime configuration.
// Local runs use the development API. Production uses the same HTTPS origin.
(function configureBrightAcademyFrontend() {
  const isLocalFrontend = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
  const localApiHost = window.location.hostname === 'localhost' ? 'localhost' : '127.0.0.1';
  const isFilePreview = window.location.protocol === 'file:';

  window.BRIGHT_CONFIG ||= {
    apiBase: isLocalFrontend || isFilePreview ? `http://${localApiHost}:4000/api` : `${window.location.origin}/api`
  };
})();
