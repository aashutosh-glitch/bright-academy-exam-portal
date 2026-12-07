// ===================== MODAL / TOAST =====================
function closeModal(id) { document.getElementById(id).style.display='none'; }

// Body lives in js/shared/ui.js; the 4000 ms dismissal is this page's behaviour.
function showToast(msg, type = 'success') { showPortalToast(msg, type, 4000); }
