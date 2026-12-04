export function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    profileImageData: user.profileImageData,
    role: user.role,
    status: user.status,
    mfaEnabled: user.mfaEnabled,
    studentProfile: user.studentProfile,
    teacherProfile: user.teacherProfile
  };
}
