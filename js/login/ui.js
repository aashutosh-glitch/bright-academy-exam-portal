function showToast(msg, type='success') {
  let area = document.querySelector('.toast-area');
  if (!area) { area = document.createElement('div'); area.className='toast-area'; document.body.appendChild(area); }
  const t = document.createElement('div');
  t.className='toast '+type; t.textContent=msg;
  area.appendChild(t);
  setTimeout(()=>t.remove(), 3500);
}
