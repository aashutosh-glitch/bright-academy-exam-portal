// If already logged in redirect
window.addEventListener('DOMContentLoaded', async () => {
  try {
    const params = new URLSearchParams(window.location.search);
    const forceLogin = params.has('logout') || params.has('forceLogin');
    if (forceLogin) {
      sessionStorage.removeItem('ces_session');
      sessionStorage.removeItem('ba_shared_data');
    }
    const result = await window.BrightAPI.me();
    if (!forceLogin && result.user?.role) redirectForRole(result.user.role);
  } catch(e) {
    sessionStorage.removeItem('ces_session');
    sessionStorage.removeItem('ba_shared_data');
  }
});
