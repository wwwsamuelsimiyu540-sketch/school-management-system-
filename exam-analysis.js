/* Examination release analysis for My School System Manager.
   Uses the authenticated school's already-loaded records; no demo data or cross-school queries. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof data === 'undefined') return;

  const escText = v => typeof esc === 'function' ? esc(v == null ? '' : String(v)) : String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const levelName = grade => {
    if (typeof level === 'function') return level(grade);
    const n = Number(String(grade || '').replace(/[^0-9]/g, ''));
    return n <= 6 ? 'Primary' : n <= 9 ? 'Junior School' : 'Senior School';
  };
  const validMark = m => m !== null && m !== undefined && m !== '' && Number.isFinite(Number(m));
  const average = values => values.length ? values.reduce((a,b) => a+b, 0) / values.length : null;
  const fmt = n => n == null ? '—' : Number(n).toFixed(2);
  const statBox = (label, value) => '<div class="stat"><div class="muted small">'+escText(label)+'</div><div class="num">'+escText(value)+'</div></div>';
  const table = (heads, rows) => '<div class="tablewrap"><table><thead><tr>'+heads.map(x=>'<th>'+escText(x)+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(r=>'<tr>'+r.map(x=>'<td>'+escText(x)+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+heads.length+'" class="muted">No submitted marks available for this selection.</td></tr>')+'</tbody></table></div>';

  function buildAnalysis(grade, stream, examId) {
    const students = data.students || [], subjects = data.subjects || [], exams = data.exams || [];
    const submitted = (data.marks || []).filter(m => m.status === 'submitted' && (!examId || String(m.exam_id) === String(examId)) && validMark(m.marks));
    const byStudent = new Map();
    const scoped = [];
    submitted.forEach(m => {
      const st = students.find(s => String(s.id) === String(m.student_id));
      if (!st || (grade && String(st.grade) !== String(grade)) || (stream && String(st.stream || '') !== String(stream))) return;
      const mark = Number(m.marks);
      const subject = subjects.find(s => String(s.id) === String(m.subject_id)) || {};
      const rec = {mark, student:st, subject:subject.name || 'Unknown subject', subjectId:m.subject_id};
      scoped.push(rec);
      const key = String(st.id);
      if (!byStudent.has(key)) byStudent.set(key, {student:st, marks:[], subjects:[]});
      byStudent.get(key).marks.push(mark);
      byStudent.get(key).subjects.push(rec);
    });
    const learners = [...byStudent.values()].map(x => ({...x, average:average(x.marks)}));
    const classGroups = new Map();
    learners.forEach(x => {
      const key = [x.student.grade || '', x.student.stream || ''].join('|');
      if (!classGroups.has(key)) classGroups.set(key, []);
      classGroups.get(key).push(x);
    });
    classGroups.forEach(group => group.sort((a,b) => b.average-a.average || String(a.student.full_name||a.student.name||'').localeCompare(String(b.student.full_name||b.student.name||''))));
    const subjectGroups = new Map();
    scoped.forEach(x => {
      const key = [x.student.grade || '', x.student.stream || '', x.subject].join('|');
      if (!subjectGroups.has(key)) subjectGroups.set(key, []);
      subjectGroups.get(key).push(x.mark);
    });
    const subjectRows = [...subjectGroups.entries()].map(([key, vals]) => {
      const [g,s,sub] = key.split('|');
      return [g,s || 'All streams',sub,vals.length,fmt(average(vals)),Math.max(...vals),Math.min(...vals)];
    }).sort((a,b)=>String(a[0]).localeCompare(String(b[0]),undefined,{numeric:true})||String(a[1]).localeCompare(String(b[1]))||String(a[2]).localeCompare(String(b[2])));
    const level = grade ? levelName(grade) : 'All school levels';
    const exam = exams.find(x => String(x.id) === String(examId));
    const mean = average(scoped.map(x=>x.mark));
    const distribution = new Map();
    learners.forEach(x => {
      let label = 'Not graded';
      if (typeof gradeForMark === 'function') {
        const g = gradeForMark(x.average, x.student.grade);
        label = g && (g.grade_label || g.grade || g.label) || label;
      }
      distribution.set(label, (distribution.get(label)||0)+1);
    });
    const distributionRows = [...distribution.entries()].sort((a,b)=>b[1]-a[1]).map(x=>[x[0],x[1]]);
    const rankingRows = [];
    [...classGroups.entries()].sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})).forEach(([key, group]) => {
      group.forEach((x,i) => rankingRows.push([i+1,x.student.admission_no||x.student.admission_number||'—',x.student.full_name||x.student.name||'—',x.student.grade||'—',x.student.stream||'—',x.marks.length,fmt(x.average)]));
    });
    const classRows = [...classGroups.entries()].map(([key, group]) => {
      const [g,s] = key.split('|');
      return [g,s||'All streams',group.length,fmt(average(group.map(x=>x.average))),group[0]?.student.full_name||group[0]?.student.name||'—',fmt(group[0]?.average)];
    }).sort((a,b)=>Number(b[3])-Number(a[3]));
    const pathwayRows = new Map();
    learners.forEach(x => {
      const p = x.student.pathway || (level==='Senior School'?'Unassigned':'Not applicable');
      if (!pathwayRows.has(p)) pathwayRows.set(p, []);
      pathwayRows.get(p).push(x.average);
    });
    const pathwayTable = [...pathwayRows.entries()].map(([p,vals])=>[p,vals.length,fmt(average(vals))]).sort((a,b)=>Number(b[2])-Number(a[2]));
    const improvements = [];
    const examsSorted = exams.slice().sort((a,b)=>String(a.academic_year||'').localeCompare(String(b.academic_year||''))||String(a.term||'').localeCompare(String(b.term||'')));
    if (examId && examsSorted.length > 1) {
      const idx = examsSorted.findIndex(x=>String(x.id)===String(examId));
      const previous = examsSorted[idx-1];
      if (previous) {
        const prevMarks = (data.marks||[]).filter(m=>String(m.exam_id)===String(previous.id)&&m.status==='submitted'&&validMark(m.marks));
        const prevMap = new Map();
        prevMarks.forEach(m=>{const k=String(m.student_id);if(!prevMap.has(k))prevMap.set(k,[]);prevMap.get(k).push(Number(m.marks));});
        learners.forEach(x=>{const old=prevMap.get(String(x.student.id));if(old?.length)improvements.push([x.student.full_name||x.student.name||'—',x.student.grade||'—',x.student.stream||'—',fmt(average(old)),fmt(x.average),fmt(x.average-average(old))]);});
      }
    }
    return {level,exam,scoped,learners,subjectRows,distributionRows,rankingRows,classRows,pathwayTable,improvements,mean};
  }

  window.renderAcademicAnalysisResults = function(grade, stream, examId) {
    const a = buildAnalysis(grade,stream,examId);
    const top = '<section class="panel"><h2>'+escText(a.level)+' examination analysis'+(a.exam?' — '+escText(a.exam.name):'')+'</h2><p class="muted small">Only submitted, numeric marks are analysed. Rankings are calculated separately within each grade and stream. Missing marks are excluded, not counted as zero.</p><div class="stats">'+statBox('Mark records',a.scoped.length)+statBox('Learners assessed',a.learners.length)+statBox('Class / stream groups',a.classRows.length)+statBox('Overall mean',fmt(a.mean))+'</div></section>';
    const distribution = '<section class="panel"><h2>Achievement / grade distribution</h2>'+table(['Grade / achievement band','Learners'],a.distributionRows)+'</section>';
    const classes = '<section class="panel"><h2>Class and stream comparison</h2>'+table(['Grade','Stream','Learners','Mean average','Top learner','Top average'],a.classRows)+'</section>';
    const subjects = '<section class="panel"><h2>Subject performance analysis</h2>'+table(['Grade','Stream','Subject','Marks entered','Mean','Highest','Lowest'],a.subjectRows)+'</section>';
    const ranking = '<section class="panel"><h2>Class and stream learner rankings</h2>'+table(['Position','Admission no.','Learner','Grade','Stream','Subjects assessed','Average'],a.rankingRows)+'</section>';
    const pathway = a.level==='Senior School' ? '<section class="panel"><h2>Senior School pathway analysis</h2>'+table(['Pathway','Learners','Mean average'],a.pathwayTable)+'</section>' : '';
    const progress = '<section class="panel"><h2>Progress compared with previous examination</h2>'+table(['Learner','Grade','Stream','Previous average','Current average','Change'],a.improvements)+'</section>';
    const notes = '<p class="muted small">The average is the arithmetic mean of each learner’s available submitted subject marks. This is a descriptive analysis, not a replacement for the official CBE/CBC achievement decisions or any school-approved weighting policy. Tied averages share the same performance level in the underlying score; displayed positions follow stable name ordering.</p>';
    return top+distribution+classes+subjects+ranking+pathway+progress+notes;
  };

  const originalExamPage = window.examinationsWorkflowPage;
  if (typeof originalExamPage === 'function') {
    window.examinationsWorkflowPage = function() {
      const html = originalExamPage.apply(this, arguments);
      const exams = (data.exams||[]).filter(ex => (data.examControls||[]).some(c=>String(c.exam_id)===String(ex.id)&&c.status==='published'));
      if (!exams.length) return html;
      const options = exams.map(ex=>'<option value="'+escText(ex.id)+'">'+escText(ex.name)+' · '+escText(ex.academic_year||'')+' '+escText(ex.term||'')+'</option>').join('');
      return html + '<section class="panel" id="releasedExamAnalysis"><h2>Released examination analysis</h2><p class="muted small">Choose a published examination to open its level-specific performance analysis, class comparisons, subject analysis and class/stream rankings.</p><div class="fields"><div><label for="releasedAnalysisExam">Published examination</label><select id="releasedAnalysisExam">'+options+'</select></div><div class="actions"><button type="button" id="openReleasedAnalysis">View released analysis</button></div></div></section>';
    };
  }
  document.addEventListener('click', function(e) {
    if (e.target && e.target.id === 'openReleasedAnalysis') {
      const examId = document.getElementById('releasedAnalysisExam')?.value || '';
      if (typeof go === 'function') go('Academic Analysis');
      setTimeout(function() {
        const select = document.getElementById('aaExam');
        if (select) { select.value = examId; select.dispatchEvent(new Event('change',{bubbles:true})); }
        const button = document.getElementById('aaGenerate');
        if (button) button.click();
      }, 80);
    }
  });
})();