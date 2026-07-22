// ===================== GRADING =====================
function gradeSubmission(exam, studentAnswers) {
  let correct = 0, total = exam.questions.length;
  exam.questions.forEach(q => {
    if (q.type === 'written') return;
    const ans = studentAnswers[q.id];
    const correctKeys = q.correctKeys.slice().sort().join(',');
    let studentKeys = '';
    if (q.type === 'multi') {
      studentKeys = (ans || []).sort().join(',');
    } else {
      studentKeys = ans || '';
    }
    if (studentKeys === correctKeys) correct++;
  });
  return parseFloat(((correct/total)*100).toFixed(2));
}
