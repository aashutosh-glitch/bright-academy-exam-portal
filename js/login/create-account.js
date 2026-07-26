let createAccountInFlight = false;

function showCreateAccount() {
  document.getElementById('loginCard').style.display = 'none';
  document.getElementById('createCard').style.display = 'block';
  setTimeout(()=>document.getElementById('createName')?.focus(), 50);
}

async function createAccount() {
  if (createAccountInFlight) return;
  const name = document.getElementById('createName').value.trim();
  const email = document.getElementById('createEmail').value.trim().toLowerCase();
  const password = document.getElementById('createPassword').value;
  const classOrDepartment = document.getElementById('createClass').value.trim();
  const sectionOrPhone = document.getElementById('createSection').value.trim();
  const studentSectionId = document.getElementById('createStudentSection')?.value || '';
  const btn = document.querySelector('#createCard .real-login-btn');
  const role = createRole === 'teacher' ? 'teacher' : 'student';

  if (!name || !email || !password) { showToast('Fill name, email and password.','error'); return; }
  if (!email.endsWith('@gmail.com')) { showToast('Use a Gmail address.','error'); return; }
  if (password.length < 10) { showToast('Password must be at least 10 characters.','error'); return; }
  if (role === 'student' && !studentSectionId) { showToast('Select your student section.','error'); return; }

  createAccountInFlight = true;
  btn.disabled = true;
  btn.textContent = role === 'teacher'
    ? initialAdminRequired ? 'Creating admin...' : 'Requesting...'
    : 'Creating...';
  try {
    const result = await window.BrightAPI.register({
      name,
      email,
      password,
      role,
      profile: role === 'teacher'
        ? { department: classOrDepartment, phone: sectionOrPhone }
        : { className: classOrDepartment, studentSectionId }
    });
    if (result.pending) {
      showToast(result.message || 'Teacher request submitted for admin approval.', 'success');
      showLogin();
      document.getElementById('loginEmail').value = email;
      document.getElementById('loginPassword').value = '';
      createAccountInFlight = false;
      btn.disabled = false;
      refreshCreateRoleCopy();
      return;
    }
    redirectForRole(result.user.role);
  } catch(e) {
    showToast(e.message || 'Could not create ID.','error');
    createAccountInFlight = false;
    btn.disabled = false;
    refreshCreateRoleCopy();
  }
}

function showLogin() {
  document.getElementById('createCard').style.display = 'none';
  document.getElementById('loginCard').style.display = 'block';
}
