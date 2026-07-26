// Bright Academy — Login Logic

let selectedRole = 'student';
let createRole = 'student';
let initialAdminRequired = false;
let publicStudentSections = [];

function selectRole(role, btn) {
  selectedRole = role;
  document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function selectCreateRole(role, btn) {
  createRole = role === 'teacher' ? 'teacher' : 'student';
  document.querySelectorAll('[data-create-role]').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  refreshCreateRoleCopy();
}

function refreshCreateRoleCopy() {
  const classField = document.getElementById('createClass');
  const sectionField = document.getElementById('createSection');
  const sectionSelect = document.getElementById('createStudentSection');
  const classLabel = document.getElementById('createClassLabel');
  const sectionLabel = document.getElementById('createSectionLabel');
  const help = document.getElementById('teacherRequestHelp');
  const submit = document.querySelector('#createCard .real-login-btn');
  const teacherRoleBtn = document.querySelector('[data-create-role="teacher"]');
  if (createRole === 'teacher') {
    if (classLabel) classLabel.textContent = 'Department / Subject';
    if (classField) classField.placeholder = 'Accounting';
    if (sectionLabel) sectionLabel.textContent = 'Phone';
    if (sectionField) {
      sectionField.classList.remove('is-hidden');
      sectionField.placeholder = 'Optional phone number';
      sectionField.disabled = false;
    }
    if (sectionSelect) {
      sectionSelect.classList.add('is-hidden');
      sectionSelect.disabled = true;
    }
    if (teacherRoleBtn) teacherRoleBtn.textContent = initialAdminRequired ? 'Initial admin' : 'Teacher request';
    if (help) {
      help.textContent = initialAdminRequired
        ? 'No active admin exists yet. This teacher account will become the initial admin immediately.'
        : 'Teacher accounts are reviewed by an admin before access is opened.';
      help.style.display = 'block';
    }
    if (submit) submit.textContent = initialAdminRequired ? 'Create Admin Account' : 'Request Teacher Access';
    return;
  }
  if (classLabel) classLabel.textContent = 'Class / Grade';
  if (classField) classField.placeholder = 'Grade 12';
  if (sectionLabel) sectionLabel.textContent = 'Student section';
  if (sectionField) {
    sectionField.classList.add('is-hidden');
    sectionField.disabled = true;
  }
  if (sectionSelect) {
    sectionSelect.classList.remove('is-hidden');
    sectionSelect.disabled = false;
  }
  if (help) help.style.display = 'none';
  if (teacherRoleBtn) teacherRoleBtn.textContent = initialAdminRequired ? 'Initial admin' : 'Teacher request';
  if (submit) submit.textContent = 'Create ID';
}

function redirectForRole(role) {
  window.location.href = role === 'admin' ? 'admin.html?v=20260717-1' : 'student.html?v=20260717-1';
}

function continueWithGoogleAccount() {
  showToast('Google one-tap needs Google OAuth keys before it can be activated. For now, use your Gmail address and password here.', 'warning');
}

async function loadBootstrapStatus() {
  try {
    const status = await window.BrightAPI.bootstrapStatus();
    initialAdminRequired = Boolean(status.initialAdminRequired);
    refreshCreateRoleCopy();
  } catch(e) {
    initialAdminRequired = false;
    refreshCreateRoleCopy();
  }
}

function renderCreateSectionOptions() {
  const select = document.getElementById('createStudentSection');
  if (!select) return;
  const current = select.value;
  select.innerHTML = '<option value="">Select section</option>' + publicStudentSections.map(section => (
    `<option value="${section.id}">${section.name}</option>`
  )).join('');
  select.value = current;
}

async function loadPublicStudentSections() {
  try {
    const result = await window.BrightAPI.listPublicStudentSections();
    publicStudentSections = result.sections || [];
  } catch(e) {
    publicStudentSections = [];
  }
  renderCreateSectionOptions();
}

window.addEventListener('DOMContentLoaded', () => {
  loadBootstrapStatus();
  loadPublicStudentSections();
});
