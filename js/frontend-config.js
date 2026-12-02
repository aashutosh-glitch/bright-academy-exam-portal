// Bright Academy frontend runtime configuration.
// Local runs use the local backend. Render runs use the deployed API.
(function configureBrightAcademyFrontend() {
  const isLocalFrontend = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
  const localApiHost = window.location.hostname === 'localhost' ? 'localhost' : '127.0.0.1';
  const isFilePreview = window.location.protocol === 'file:';

  window.BRIGHT_CONFIG = {
    apiBase: isLocalFrontend || isFilePreview ? `http://${localApiHost}:4000/api` : 'https://bright-academy-exam-backend.onrender.com/api'
  };
})();
