// Bright Academy — Login Logic

let selectedRole = 'student';
let createRole = 'student';

function selectRole(role, btn) {
  selectedRole = role;
  document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function selectCreateRole(role, btn) {
  createRole = 'student';
  document.querySelectorAll('[data-create-role]').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const classField = document.getElementById('createClass');
  const sectionField = document.getElementById('createSection');
  if (classField) classField.placeholder = 'Grade 12';
  if (sectionField) sectionField.disabled = false;
}

function redirectForRole(role) {
  window.location.href = role === 'admin' ? 'admin.html?v=20260717-1' : 'student.html?v=20260717-1';
}
