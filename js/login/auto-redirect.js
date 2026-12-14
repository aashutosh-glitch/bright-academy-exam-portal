// If already logged in redirect
window.addEventListener('DOMContentLoaded', async () => {
  try {
    const params = new URLSearchParams(window.location.search);
    const forceLogin = params.has('logout') || params.has('forceLogin');
    if (forceLogin) {
      removeBrowserStorage('sessionStorage', 'ces_session');
      removeBrowserStorage('sessionStorage', 'ba_shared_data');
    }
    const result = await window.BrightAPI.me();
    if (!forceLogin && result.user?.role) redirectForRole(result.user.role);
  } catch(e) {
    removeBrowserStorage('sessionStorage', 'ces_session');
    removeBrowserStorage('sessionStorage', 'ba_shared_data');
  }
});
