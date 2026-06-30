// ===================== MODAL / TOAST =====================
function closeModal(id) { document.getElementById(id).style.display='none'; }

function showToast(msg, type='success') {
  const area = document.querySelector('.toast-area');
  const t = document.createElement('div');
  t.className='toast '+type; t.textContent=msg;
  area.appendChild(t);
  setTimeout(()=>t.remove(), 4000);
}
