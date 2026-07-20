// Bright Academy — Login Logic

let selectedRole = 'student';
let createRole = 'student';

function selectRole(role, btn) {
  selectedRole = role;
  document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function selectCreateRole(role, btn) {
  createRole = role === 'teacher' ? 'teacher' : 'student';
  document.querySelectorAll('[data-create-role]').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const classField = document.getElementById('createClass');
  const sectionField = document.getElementById('createSection');
  const classLabel = document.getElementById('createClassLabel');
  const sectionLabel = document.getElementById('createSectionLabel');
  const help = document.getElementById('teacherRequestHelp');
  const submit = document.querySelector('#createCard .real-login-btn');
  if (createRole === 'teacher') {
    if (classLabel) classLabel.textContent = 'Department / Subject';
    if (classField) classField.placeholder = 'Accounting';
    if (sectionLabel) sectionLabel.textContent = 'Phone';
    if (sectionField) {
      sectionField.placeholder = 'Optional phone number';
      sectionField.disabled = false;
    }
    if (help) help.style.display = 'block';
    if (submit) submit.textContent = 'Request Teacher Access';
    return;
  }
  if (classLabel) classLabel.textContent = 'Class / Grade';
  if (classField) classField.placeholder = 'Grade 12';
  if (sectionLabel) sectionLabel.textContent = 'Section';
  if (sectionField) {
    sectionField.placeholder = 'A';
    sectionField.disabled = false;
  }
  if (help) help.style.display = 'none';
  if (submit) submit.textContent = 'Create ID';
}

function redirectForRole(role) {
  window.location.href = role === 'admin' ? 'admin.html?v=20260717-1' : 'student.html?v=20260717-1';
}

function continueWithGoogleAccount() {
  showToast('Google one-tap needs Google OAuth keys before it can be activated. For now, use your Gmail address and password here.', 'warning');
}
