function showCreateAccount() {
  document.getElementById('loginCard').style.display = 'none';
  document.getElementById('createCard').style.display = 'block';
  setTimeout(()=>document.getElementById('createName')?.focus(), 50);
}

async function createAccount() {
  const name = document.getElementById('createName').value.trim();
  const email = document.getElementById('createEmail').value.trim().toLowerCase();
  const password = document.getElementById('createPassword').value;
  const classOrDepartment = document.getElementById('createClass').value.trim();
  const sectionOrPhone = document.getElementById('createSection').value.trim();
  const btn = document.querySelector('#createCard .real-login-btn');
  const role = createRole === 'teacher' ? 'teacher' : 'student';

  if (!name || !email || !password) { showToast('Fill name, email and password.','error'); return; }
  if (!email.endsWith('@gmail.com')) { showToast('Use a Gmail address.','error'); return; }
  if (password.length < 10) { showToast('Password must be at least 10 characters.','error'); return; }

  btn.disabled = true;
  btn.textContent = role === 'teacher' ? 'Requesting...' : 'Creating...';
  try {
    const result = await window.BrightAPI.register({
      name,
      email,
      password,
      role,
      profile: role === 'teacher'
        ? { department: classOrDepartment, phone: sectionOrPhone }
        : { className: classOrDepartment, section: sectionOrPhone }
    });
    if (result.pending) {
      showToast(result.message || 'Teacher request submitted for admin approval.', 'success');
      showLogin();
      document.getElementById('loginEmail').value = email;
      document.getElementById('loginPassword').value = '';
      btn.disabled = false;
      btn.textContent = 'Request Teacher Access';
      return;
    }
    redirectForRole(result.user.role);
  } catch(e) {
    showToast(e.message || 'Could not create ID.','error');
    btn.disabled = false;
    btn.textContent = role === 'teacher' ? 'Request Teacher Access' : 'Create ID';
  }
}

function showLogin() {
  document.getElementById('createCard').style.display = 'none';
  document.getElementById('loginCard').style.display = 'block';
}
