function openQuestionModal(preselectedExamId, sectionStart) {
  const examId = preselectedExamId || qFilter;
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Open an exam folder before adding a question.','error'); return; }
  questionDraftIds = [`draft${++questionDraftCounter}`];
  document.getElementById('qModalTitle').textContent = sectionStart === 'B' ? 'Start Section B' : 'Add Questions';
  document.getElementById('editQuestionId').value = '';
  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${exam.title}</strong><span>${exam.subject} · ${exam.status}</span>`;
  document.getElementById('addQuestionDraftBtn').style.display = 'inline-flex';
  document.getElementById('saveQuestionBtn').textContent = 'Save Question';
  renderQuestionDrafts(sectionStart === 'B' ? [{ options: { __sectionStart: 'B' } }] : []);
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField(questionDraftIds[0] ? `qText_${questionDraftIds[0]}` : ''), 50);
}

function openEditQuestion(examId, qId) {
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) return;
  const q = exam.questions.find(q=>q.id===qId);
  if (!q) return;

  questionDraftIds = [`draft${++questionDraftCounter}`];
  document.getElementById('qModalTitle').textContent = 'Edit Question';
  document.getElementById('editQuestionId').value = qId;

  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${exam.title}</strong><span>${exam.subject} · ${exam.status}</span>`;
  document.getElementById('addQuestionDraftBtn').style.display = 'none';
  document.getElementById('saveQuestionBtn').textContent = 'Save Question';
  renderQuestionDrafts([q]);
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
    for (const [index, question] of draftQuestions.entries()) {
      const result = await window.BrightAPI.saveQuestion({
        examId,
        questionId: editId || undefined,
        question: {
          ...question,
          sortOrder: editId ? undefined : baseOrder + index
        }
      });
      const savedQuestion = upsertQuestionLocal(examId, result.question);
      addAuditEntry(editId ? 'QUESTION_UPDATED' : 'QUESTION_CREATED', savedQuestion.id);
      savedCount++;
    }
    await syncExamsFromApiIfReady();
    await loadExamQuestions(examId);
    closeModal('questionModal');
    qFilter = examId;
    refreshAll();
    showToast(editId
      ? 'Question updated.'
      : `${savedCount} question${savedCount!==1?'s':''} added to "${exam.title}".`, 'success');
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
