const pendingTableDrafts = new Map();

function closeQuestionEditor() {
  const examId = document.getElementById('qExamAssign')?.value;
  if (examId && !document.getElementById('editQuestionId').value) {
    // Closing must never depend on the draft being collectable: a draft that
    // fails validation used to throw here and leave the editor stuck open.
    try {
      const questions = collectQuestionDraftValues({ allowPartial: true });
      if (questions.some(question => question.options.__contentTables?.length)) {
        const section = document.getElementById('qAuthorSection').value;
        pendingTableDrafts.set(examId, { questions, section, activeIndex: questionDraftIds.indexOf(activeQuestionDraftId) });
      } else {
        pendingTableDrafts.delete(examId);
      }
    } catch {
      pendingTableDrafts.delete(examId);
    }
  }
  // A dialog opened from inside the editor (case setup, table editor) sits in
  // the top layer and would otherwise stay up after the editor hides.
  document.querySelectorAll('#questionModal dialog[open]').forEach(dialog => dialog.close());
  closeModal('questionModal');
}

// Esc and a backdrop click close the editor the way every other modal is
// expected to; without them the only way out was the header button.
// Guarded because the script is also loaded in a document-less test sandbox.
if (typeof document !== 'undefined') document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  const modal = document.getElementById('questionModal');
  if (modal && modal.style.display === 'flex') closeQuestionEditor();
});
if (typeof document !== 'undefined') document.addEventListener('click', event => {
  const modal = document.getElementById('questionModal');
  if (modal && modal.style.display === 'flex' && event.target === modal) closeQuestionEditor();
});

function openQuestionModal(preselectedExamId, sectionStart) {
  const examId = preselectedExamId || qFilter;
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Open an exam folder before adding a question.','error'); return; }
  // A second open request while the editor is already up would rebuild the
  // drafts underneath the user; treat it as the same screen instead.
  if (document.getElementById('questionModal').style.display === 'flex') return;
  const pending = !sectionStart && pendingTableDrafts.get(examId);
  questionDraftIds = (pending?.questions || [{}]).map(() => `draft${++questionDraftCounter}`);
  activeQuestionDraftId = questionDraftIds[pending?.activeIndex ?? 0];
  document.getElementById('qModalTitle').textContent = sectionStart === 'B' ? 'Start Section B' : pending ? 'Resume question draft' : 'Add Questions';
  document.getElementById('editQuestionId').value = '';
  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${escapeHTML(exam.title)}</strong><span>${escapeHTML(exam.subject)} · ${escapeHTML(exam.status)}</span>`;
  document.getElementById('saveQuestionBtn').textContent = 'Save Question';
  const section = document.getElementById('qAuthorSection');
  section.value = sectionStart || pending?.section || (exam.questions?.some(question => question.options?.__sectionStart === 'B') ? 'B' : 'A');
  document.getElementById('questionAuthorSection').hidden = false;
  section.onchange = () => renderQuestionDrafts(collectQuestionDraftValues({ allowPartial: true }));
  editedCaseTasks = new Map();
  renderQuestionDrafts(pending?.questions || (sectionStart === 'B' ? [{ options: { __sectionStart: 'B' } }] : []));
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField(questionDraftIds[0] ? `qText_${questionDraftIds[0]}` : ''), 50);
}

function openEditQuestion(examId, qId) {
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) return;
  const q = exam.questions.find(q=>q.id===qId);
  if (!q) return;

  const caseId = q.options?.__caseId;
  const tasks = caseId ? exam.questions.filter(question => question.options?.__caseId === caseId) : [q];
  questionDraftIds = tasks.map(() => `draft${++questionDraftCounter}`);
  editedCaseTasks = caseId ? new Map(tasks.map((task, index) => [questionDraftIds[index], { id: task.id, updatedAt: task.updatedAt }])) : new Map();
  activeQuestionDraftId = questionDraftIds[tasks.indexOf(q)];
  document.getElementById('questionAuthorSection').hidden = true;
  document.getElementById('qAuthorSection').value = examSectionAt(exam.questions, exam.questions.indexOf(q)) || 'A';
  document.getElementById('qModalTitle').textContent = caseId ? 'Edit case' : 'Edit Question';
  document.getElementById('editQuestionId').value = qId;

  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${escapeHTML(exam.title)}</strong><span>${escapeHTML(exam.subject)} · ${escapeHTML(exam.status)}</span>`;
  document.getElementById('saveQuestionBtn').textContent = 'Save Question';
  renderQuestionDrafts(tasks);
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField(`qText_${questionDraftIds[0]}`), 50);
}

async function saveQuestion() {
  if (questionSaveInFlight) return;
  const examId = document.getElementById('qExamAssign').value;
  const editId = document.getElementById('editQuestionId').value;
  const saveBtn = document.getElementById('saveQuestionBtn');

  if (!examId) { showToast('Please select an exam.','error'); return; }

  let draftQuestions = [];
  try {
    draftQuestions = collectQuestionDraftValues();
  } catch(e) {
    showToast(e.message || 'Please complete every question.', 'error');
    return;
  }

  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Exam not found.','error'); return; }
  if (!draftQuestions.length) { showToast('Add at least one question.','error'); return; }

  try {
    questionSaveInFlight = true;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.dataset.originalText = saveBtn.textContent;
      saveBtn.textContent = editId ? 'Saving...' : 'Saving questions...';
    }
    const baseOrder = Number(exam.questionCount || exam.questions?.length || 0);
    let savedCount = 0;
    const isCase = Boolean(draftQuestions[0].options.__caseId);
    const section = document.getElementById('qAuthorSection').value;
    if (isCase) {
      const savedTasks = editId ? questionDraftIds.map(id => editedCaseTasks.get(id) || null) : undefined;
      const result = await window.BrightAPI.saveCaseQuestions(examId, draftQuestions, { savedTasks, section });
      for (const question of result.questions) upsertQuestionLocal(examId, question);
      savedCount = result.questions.length;
    }
    for (const [index, question] of (isCase ? [] : draftQuestions).entries()) {
      const result = await window.BrightAPI.saveQuestion({
        examId,
        questionId: editId || undefined,
        question: {
          ...question,
          sortOrder: editId ? undefined : baseOrder + index,
          authorSection: editId ? undefined : section
        }
      });
      const savedQuestion = upsertQuestionLocal(examId, result.question);
      addAuditEntry(editId ? 'QUESTION_UPDATED' : 'QUESTION_CREATED', savedQuestion.id);
      savedCount++;
    }
    if (!editId) pendingTableDrafts.delete(examId);
    closeModal('questionModal');
    qFilter = examId;
    showToast(isCase ? 'Case saved.' : editId
      ? 'Question updated.'
      : `${savedCount} question${savedCount!==1?'s':''} added to "${exam.title}".`, 'success');
    try {
      await syncExamsFromApiIfReady();
      await loadExamQuestions(examId, { force: true });
      refreshAll();
    } catch {
      showToast('Saved successfully. Refresh the Question Bank to see the changes.', 'error');
    }
  } catch(e) {
    showToast(e.message || 'Could not save question.', 'error');
  } finally {
    questionSaveInFlight = false;
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = saveBtn.dataset.originalText || 'Save Question';
      delete saveBtn.dataset.originalText;
    }
  }
}

async function deleteQuestion(examId, qId) {
  return runAdminActionOnce(`question:delete:${qId}`, async () => {
    const data = getData();
    const exam = data.exams.find(e=>e.id===examId);
    if (!exam) return;
    const question = exam.questions.find(q=>q.id===qId);
    if (!question) return;
    const warning = [
      'Delete this question?',
      '',
      question.text,
      exam.status === 'published' ? 'This exam is published, so the question will be removed from the live paper.' : '',
      'This cannot be undone.'
    ].filter(Boolean).join('\n');
    if (!confirm(warning)) return;
    try {
      await window.BrightAPI.deleteQuestion(qId, examId);
      exam.questions = exam.questions.filter(q=>q.id!==qId);
      exam.questionCount = exam.questions.length;
      saveSharedData(data);
      addAuditEntry('QUESTION_DELETED', qId);
      showToast('Question deleted.','success');
      refreshAll();
    } catch(e) {
      showToast(e.message || 'Could not delete question.', 'error');
    }
  }, { busyText: 'Deleting...' });
}

window.handleContentTableEnter = handleContentTableEnter;
