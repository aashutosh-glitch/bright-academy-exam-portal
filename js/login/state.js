// Bright Academy — Login Logic

let selectedRole = 'student';
let createRole = 'student';
let publicStudentSections = [];

function selectRole(role, btn) {
  selectedRole = role;
  document.querySelectorAll('[data-role]').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function selectCreateRole(role) {
  createRole = role === 'teacher' ? 'teacher' : 'student';
  document.querySelectorAll('[data-create-role]').forEach(button => {
    const active = button.dataset.createRole === createRole;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  refreshCreateRoleCopy();
}

function refreshCreateRoleCopy() {
  const isTeacher = createRole === 'teacher';
  document.getElementById('createRollNumberField').classList.toggle('is-hidden', isTeacher);
  document.getElementById('createRollNumber').disabled = isTeacher;
  document.querySelector('[data-brand="create-subtitle"]').classList.toggle('is-hidden', isTeacher);
  const classField = document.getElementById('createClass');
  const sectionField = document.getElementById('createSection');
  const sectionSelect = document.getElementById('createStudentSection');
  const classLabel = document.getElementById('createClassLabel');
  const sectionLabel = document.getElementById('createSectionLabel');
  const help = document.getElementById('teacherRequestHelp');
  const submit = document.querySelector('#createCard .real-login-btn');
  sectionLabel.htmlFor = isTeacher ? 'createSection' : 'createStudentSection';
  if (isTeacher) {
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
    if (help) {
      help.textContent = 'Verify your Gmail with a code before your request goes to an administrator.';
      help.style.display = 'block';
    }
    if (submit) submit.textContent = 'Request Teacher Access';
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
  if (submit) submit.textContent = 'Create ID';
}

function redirectForRole(role) {
  window.location.href = role === 'admin' ? 'admin.html?v=20261201-folder-shelf' : 'student.html?v=20260717-1';
}

function continueWithGoogleAccount() {
  showToast('Google one-tap needs Google OAuth keys before it can be activated. For now, use your Gmail address and password here.', 'warning');
}

function renderCreateSectionOptions() {
  const select = document.getElementById('createStudentSection');
  if (!select) return;
  const current = select.value;
  select.replaceChildren(new Option('Select section', ''));
  publicStudentSections.forEach(section => select.add(new Option(section.name, section.id)));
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
  loadPublicStudentSections();
});
