let createAccountInFlight = false;
let pendingVerificationEmail = '';
let pendingVerificationId = '';

function showStudentEmailVerification(email, message='Enter the code sent to your Gmail address.') {
  pendingVerificationEmail = email;
  document.getElementById('loginCard').style.display = 'none';
  document.getElementById('createCard').style.display = 'block';
  document.getElementById('createAccountFields').classList.add('is-hidden');
  document.getElementById('createAccountRoleSelector').classList.add('is-hidden');
  document.querySelector('#createCard .login-card-header').classList.add('is-hidden');
  document.getElementById('emailVerificationSection').classList.remove('is-hidden');
  document.getElementById('emailVerificationMessage').textContent = `${message} ${email}`;
  document.getElementById('emailVerificationCode').focus();
}

function showCreateAccount() {
  selectCreateRole(selectedRole === 'admin' ? 'teacher' : 'student');
  document.getElementById('createAccountFields').classList.remove('is-hidden');
  document.getElementById('createAccountRoleSelector').classList.remove('is-hidden');
  document.getElementById('emailVerificationSection').classList.add('is-hidden');
  document.querySelector('#createCard .login-card-header').classList.remove('is-hidden');
  pendingVerificationEmail = '';
  pendingVerificationId = '';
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
  const rollNumber = document.getElementById('createRollNumber')?.value.trim() || '';
  const btn = document.querySelector('#createCard .real-login-btn');
  const role = createRole === 'teacher' ? 'teacher' : 'student';

  if (!name || !email || !password) { showToast('Fill name, email and password.','error'); return; }
  if (!email.endsWith('@gmail.com')) { showToast('Use a Gmail address.','error'); return; }
  if (password.length < 10) { showToast('Password must be at least 10 characters.','error'); return; }
  if (role === 'student' && !studentSectionId) { showToast('Select your student section.','error'); return; }

  if (role === 'student' && !/^0*[1-9]\d{0,19}$/.test(rollNumber)) { showToast('Enter your roll number as a positive whole number.','error'); return; }
  if (!document.getElementById('createPolicyAgreement').reportValidity()) return;

  createAccountInFlight = true;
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
        : { className: classOrDepartment, studentSectionId, rollNumber }
    });
    if (result.emailVerificationRequired) {
      pendingVerificationId = result.verificationId;
      showStudentEmailVerification(email, result.message);
      showToast(result.message, 'success');
      createAccountInFlight = false;
      btn.disabled = false;
      refreshCreateRoleCopy();
      return;
    }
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

async function verifyStudentEmail() {
  const email = pendingVerificationEmail || document.getElementById('loginEmail').value.trim().toLowerCase();
  const code = document.getElementById('emailVerificationCode').value.trim();
  if (!email || !/^\d{6}$/.test(code)) { showToast('Enter the 6-digit code sent to your Gmail.','error'); return; }
  try {
    const result = await window.BrightAPI.verifyStudentEmail({ email, code, verificationId: pendingVerificationId });
    if (result.pending) {
      pendingVerificationEmail = '';
      pendingVerificationId = '';
      selectRole('admin', document.querySelector('[data-role="admin"]'));
      showLogin();
      document.getElementById('loginEmail').value = email;
      document.getElementById('loginPassword').value = '';
      showToast(result.message, 'success');
      return;
    }
    if (!result.user) throw new Error('Email verification failed. Request a new code.');
    redirectForRole(result.user.role);
  } catch(e) {
    showToast(e.message || 'Could not verify email.','error');
  }
}

async function resendStudentVerification() {
  const email = pendingVerificationEmail || document.getElementById('loginEmail').value.trim().toLowerCase();
  if (!email) { showToast('Enter your Gmail address first.','error'); return; }
  try {
    const result = await window.BrightAPI.resendStudentVerification(email, pendingVerificationId);
    showStudentEmailVerification(email, result.message || 'If the account needs verification, a new code has been sent.');
    showToast(result.message || 'If the account needs verification, a new code has been sent.', 'success');
  } catch(e) {
    showToast(e.message || 'Could not send a new code.','error');
  }
}

function showLogin() {
  document.getElementById('createCard').style.display = 'none';
  document.getElementById('loginCard').style.display = 'block';
}
