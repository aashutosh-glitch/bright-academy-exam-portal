function showCreateAccount() {
  document.getElementById('loginCard').style.display = 'none';
  document.getElementById('createCard').style.display = 'block';
  setTimeout(()=>document.getElementById('createName')?.focus(), 50);
}

async function createAccount() {
  const name = document.getElementById('createName').value.trim();
  const email = document.getElementById('createEmail').value.trim().toLowerCase();
  const password = document.getElementById('createPassword').value;
  const className = document.getElementById('createClass').value.trim();
  const section = document.getElementById('createSection').value.trim();
  const btn = document.querySelector('#createCard .real-login-btn');

  if (!name || !email || !password) { showToast('Fill name, email and password.','error'); return; }
  if (!email.endsWith('@brightacademy.edu.np')) { showToast('Use a Bright Academy email address.','error'); return; }
  if (password.length < 10) { showToast('Password must be at least 10 characters.','error'); return; }

  btn.disabled = true;
  btn.textContent = 'Creating...';
  try {
    const result = await window.BrightAPI.register({
      name,
      email,
      password,
      role: 'student',
      profile: { className, section }
    });
    redirectForRole(result.user.role);
  } catch(e) {
    showToast(e.message || 'Could not create ID.','error');
    btn.disabled = false;
    btn.textContent = 'Create ID';
  }
}

function showLogin() {
  document.getElementById('createCard').style.display = 'none';
  document.getElementById('loginCard').style.display = 'block';
}
