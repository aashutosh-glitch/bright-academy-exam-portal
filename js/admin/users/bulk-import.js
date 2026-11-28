function openBulkUserModal() {
  document.getElementById('bulkUserCsv').value = 'name,email,role,password,className,section,phone,guardian,address\n';
  document.getElementById('bulkUserResult').textContent = '';
  document.getElementById('bulkUserModal').style.display = 'flex';
}

function isStrongPassword(password) {
  return typeof password === 'string'
    && password.length >= 10
    && /[A-Z]/.test(password)
    && /[a-z]/.test(password)
    && /[0-9]/.test(password);
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim());
  return lines.slice(1).map(line => {
    const cells = line.split(',').map(c => c.trim());
    const row = Object.fromEntries(headers.map((h, i) => [h, cells[i] || '']));
    return {
      name: row.name,
      email: row.email,
      role: (row.role || 'STUDENT').toUpperCase(),
      password: row.password,
      profile: {
        className: row.className,
        section: row.section,
        phone: row.phone,
        guardian: row.guardian,
        address: row.address
      }
    };
  });
}

async function importUsersFromCsv() {
  return runAdminActionOnce('user:bulk-import', importUsersFromCsvUnlocked, {
    buttonSelector: '#bulkUserModal .btn-primary',
    busyText: 'Importing...'
  });
}

async function importUsersFromCsvUnlocked() {
  const users = parseCsv(document.getElementById('bulkUserCsv').value);
  if (!users.length) { showToast('Paste at least one CSV user row.', 'error'); return; }
  try {
    const result = await window.BrightAPI.bulkCreateUsers(users);
    document.getElementById('bulkUserResult').textContent = `Created ${result.created.length}. Errors ${result.errors.length}.`;
    showToast(`Imported ${result.created.length} users.`, result.errors.length ? 'warning' : 'success');
    addAuditEntry('USER_BULK_IMPORT', String(result.created.length));
    renderStudents();
  } catch(e) {
    showToast(e.message || 'Could not import users.', 'error');
  }
}
