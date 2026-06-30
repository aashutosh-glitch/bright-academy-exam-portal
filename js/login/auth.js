async function loginWithPassword() {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const btn = document.querySelector('.real-login-btn');
  if (!email || !password) { showToast('Enter email and password.','error'); return; }
  btn.disabled = true;
  btn.textContent = 'Signing in...';
  try {
    const result = await window.BrightAPI.login({ email, password });
    if (!result.user || result.user.role !== selectedRole) {
      await window.BrightAPI.logout();
      throw new Error(`Use the ${result.user?.role === 'admin' ? 'Teacher / Admin' : 'Student'} tab for this account.`);
    }
    redirectForRole(result.user.role);
  } catch(e) {
    showToast(e.message || 'Sign in failed.','error');
    btn.disabled = false;
    btn.textContent = 'Sign in';
  }
}
