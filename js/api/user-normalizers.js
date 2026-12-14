function normalizeRole(role) {
  const value = String(role || '').toLowerCase();
  if (['admin', 'teacher', 'super_admin'].includes(value)) return 'admin';
  return value || 'student';
}

function normalizeUser(user) {
  if (!user) return null;
  const role = normalizeRole(user.role);
  const profile = (role === 'admin' ? user.teacherProfile : user.studentProfile) || user.profile || {};
  return {
    userId: user.userId || user.id,
    id: user.id || user.userId,
    email: user.email,
    role,
    roleRaw: user.role,
    name: user.name,
    profileImageData: user.profileImageData || '',
    loginTime: Date.now(),
    profile: {
      studentSectionId: profile.studentSectionId || '',
      studentSectionName: profile.studentSection?.name || profile.studentSectionName || '',
      className: profile.className || '',
      section: profile.section || '',
      phone: profile.phone || '',
      guardian: profile.guardian || '',
      address: profile.address || '',
      rollNumber: profile.rollNumber || '',
      department: profile.department || ''
    }
  };
}

function normalizeManagedUser(user) {
  const normalized = normalizeUser(user);
  return {
    ...normalized,
    status: user.status || 'ACTIVE',
    lastLoginAt: user.lastLoginAt ? Date.parse(user.lastLoginAt) : null,
    createdAt: user.createdAt ? Date.parse(user.createdAt) : null,
    violationCount: user.violationCount || 0,
    attemptCount: user.attemptCount || 0
  };
}

function normalizeAuditLog(log) {
  return {
    id: log.id,
    action: log.action,
    entityType: log.entityType || '',
    entityId: log.entityId || '',
    severity: log.severity || 'INFO',
    ipAddress: log.ipAddress || '',
    userAgent: log.userAgent || '',
    before: log.before || null,
    after: log.after || null,
    createdAt: log.createdAt ? Date.parse(log.createdAt) : null,
    actorName: log.actor?.name || '',
    actorEmail: log.actor?.email || 'System',
    actorRole: normalizeRole(log.actor?.role || '')
  };
}
