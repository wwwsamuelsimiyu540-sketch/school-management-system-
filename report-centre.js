/* My School System Manager — school-specific examination report centre.
   Uses the existing authenticated school data and existing Academic Reports page. */
(function () {
  'use strict';
  if (typeof reports !== 'function') return;
  const originalReports = reports;
  const pathways = ['STEM', 'Social Sciences', 'Arts & Sports Science'];
  const safe = value => typeof esc === 'function' ? esc(value == null ? '' : String(value)) : String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const getSchoolKey = () => 'msm-report-design-' + String(typeof sid === 'function' ? sid() : 'school');
  const loadDesign = () => { try { return JSON.parse(localStorage.getItem(getSchoolKey()) || '{}'); } catch (_) { return {}; } };
  const saveDesign = design => { try { localStorage.setItem(getSchoolKey(), JSON.stringify(design)); return true; } catch (_) { return false; } };
  const levelForGrade = grade => typeof level === 'function' ? level(grade) : (Number(String(grade).replace(/[^0-9]/g,'')) <= 6 ? 'Primary' : Number(String(grade).replace(/[^0-9]/g,'')) <= 9 ? 'Junior School' : 'Senior School');
  const getStudents = () => (data.students || []).slice();
  const getClasses = () => (data.classes || []).slice();
  const schoolName = () => (typeof school !== 'undefined' && school && (school.name || school.school_name)) || 'School';
  const logoUrl = () => (typeof school !== 'undefined' && school && (school.logo_url || school.logo)) || '';

  function classListBuilderMarkup() {
    return '<section class="panel" id="classListBuilder"><h2>Class List Generator</h2>' +
      '<p class="muted small">Generate a class register using student information, subject names only, or examination results. All records are read from the school database.</p>' +
      '<div class="fields"><div><label for="clGrade">Class / grade</label><select id="clGrade"><option value="">Select class</option>'+[...new Set(getClasses().map(x=>x.grade).concat(getStudents().map(x=>x.grade)).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true})).map(g=>'<option value="'+safe(g)+'">'+safe(g)+'</option>').join('')+'</select></div>' +
      '<div><label for="clStream">Stream</label><select id="clStream"><option value="">All streams</option></select></div>' +
      '<div><label for="clMode">List format</label><select id="clMode"><option value="info">Student information</option><option value="subjects">Student information + subject names</option><option value="results">Subjects with marks and analysis</option></select></div>' +
      '<div><label for="clExam">Examination</label><select id="clExam"><option value="">Select examination</option>'+(data.exams||[]).map(x=>'<option value="'+safe(x.id)+'">'+safe(x.name||x.title||'Examination')+' · '+safe(x.academic_year||'')+' '+safe(x.term||'')+'</option>').join('')+'</select></div></div>' +
      '<div class="fields"><div><label for="clSubjects">Subjects to include</label><select id="clSubjects" multiple size="5" style="min-height:110px"></select><small class="muted">Leave all selected to include every subject offered to this class.</small></div>' +
      '<div><label>Analysis columns</label><label><input id="clShowMarks" type="checkbox" checked style="width:auto"> Marks</label><label><input id="clShowGrades" type="checkbox" checked style="width:auto"> Subject grades</label><label><input id="clShowAverage" type="checkbox" checked style="width:auto"> Average</label><label><input id="clShowMeanGrade" type="checkbox" checked style="width:auto"> Mean grade</label><label><input id="clShowPosition" type="checkbox" checked style="width:auto"> Class position</label></div></div>' +
      '<div class="actions"><button type="button" id="clPreview">Generate preview</button><button type="button" class="secondary" id="clPrint">Print / Save PDF</button><button type="button" class="secondary" id="clCsv">Export Excel-compatible CSV</button></div>' +
      '<p id="clStatus" class="muted small">Choose a class, then select the list format.</p><div id="clPreviewArea" class="tablewrap"></div></section>';
  }
  function classListRows() {
    const grade=document.getElementById('clGrade')?.value||'', stream=document.getElementById('clStream')?.value||'', mode=document.getElementById('clMode')?.value||'info', examId=document.getElementById('clExam')?.value||'';
    const learners=getStudents().filter(s=>String(s.grade)===grade&&(!stream||String(s.stream||'')===stream)).sort((a,b)=>String(a.full_name||a.name||'').localeCompare(String(b.full_name||b.name||'')));
    const subjects=(data.subjects||[]).filter(s=>String(s.grade)===grade&&(!s.education_level||s.education_level===levelForGrade(grade))).filter(s=>levelForGrade(grade)!=='Senior School'||learners.length===0||learners.some(st=>String(st.pathway||'')===String(s.pathway||'')&&String(st.track||'')===String(s.track||'')));
    const chosen=[...document.getElementById('clSubjects')?.selectedOptions||[]].map(o=>o.value);
    const selected=chosen.length?subjects.filter(s=>chosen.includes(String(s.id))):subjects;
    const marks=(data.marks||[]).filter(m=>String(m.exam_id)===examId&&m.status==='submitted');
    const result=learners.map(st=>{
      const subjectValues=selected.map(su=>{const m=marks.find(x=>String(x.student_id)===String(st.id)&&String(x.subject_id)===String(su.id));const gr=m?gradeForMark(m.marks,grade):null;return {subject:su.name,marks:m?.marks??null,grade:gr?.grade_label||gr?.grade||gr?.label||''};});
      const numeric=subjectValues.filter(x=>x.marks!==null&&x.marks!=='').map(x=>Number(x.marks)).filter(Number.isFinite),avg=numeric.length?numeric.reduce((a,b)=>a+b,0)/numeric.length:null,mean=avg===null?null:gradeForMark(avg,grade);
      return {student:st,subjects:subjectValues,average:avg,meanGrade:mean?.grade_label||mean?.grade||mean?.label||''};
    });
    const ranked=result.filter(x=>x.average!==null).sort((a,b)=>b.average-a.average);
    ranked.forEach((x,i)=>{x.position=i+1;});
    result.forEach(x=>{if(x.position==null)x.position='—';});
    return {learners:result,subjects:selected,mode,examId,grade,stream};
  }
  function classListTableHtml(pack) {
    const mode=pack.mode, showMarks=document.getElementById('clShowMarks')?.checked!==false, showGrades=document.getElementById('clShowGrades')?.checked!==false;
    const showAvg=document.getElementById('clShowAverage')?.checked!==false, showMean=document.getElementById('clShowMeanGrade')?.checked!==false, showPos=document.getElementById('clShowPosition')?.checked!==false;
    let headers=['No.','Admission number','Student name'];
    if(mode==='info')headers.push('Gender','Date of birth','Parent / guardian','Parent phone');
    if(mode!=='info')pack.subjects.forEach(s=>headers.push(s.name));
    if(mode==='results'){if(showAvg)headers.push('Average');if(showMean)headers.push('Mean grade');if(showPos)headers.push('Position');}
    const rows=pack.learners.map((r,i)=>{
      const s=r.student, cells=[i+1,s.admission_no||s.admission_number||'',s.full_name||s.name||''];
      if(mode==='info')cells.push(s.gender||'',s.date_of_birth||'',s.parent_name||s.guardian_name||'',s.parent_phone||s.guardian_phone||'');
      if(mode!=='info')r.subjects.forEach(v=>{let cell=v.marks===null?'—':v.marks;if(mode==='results'){if(showMarks&&showGrades)cell=v.marks===null?'—':String(v.marks)+' / '+(v.grade||'—');else if(showMarks)cell=v.marks===null?'—':v.marks;else if(showGrades)cell=v.grade||'—';else cell=v.marks===null?'—':v.marks;}cells.push(cell);});
      if(mode==='results'){if(showAvg)cells.push(r.average===null?'—':r.average.toFixed(2));if(showMean)cells.push(r.meanGrade||'—');if(showPos)cells.push(r.position);}
      return '<tr>'+cells.map(v=>'<td>'+safe(v)+'</td>').join('')+'</tr>';
    });
    return '<table><thead><tr>'+headers.map(h=>'<th>'+safe(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
  }
  function updateClassListFilters() {
    const grade=document.getElementById('clGrade')?.value||'', streamEl=document.getElementById('clStream'), subjectEl=document.getElementById('clSubjects');
    if(!streamEl||!subjectEl)return;
    const streams=[...new Set(getClasses().filter(c=>!grade||String(c.grade)===grade).map(c=>c.stream).concat(getStudents().filter(s=>!grade||String(s.grade)===grade).map(s=>s.stream)).filter(Boolean))].sort();
    streamEl.innerHTML='<option value="">All streams</option>'+streams.map(s=>'<option value="'+safe(s)+'">'+safe(s)+'</option>').join('');
    const subjects=(data.subjects||[]).filter(s=>String(s.grade)===grade&&(!s.education_level||s.education_level===levelForGrade(grade)));
    subjectEl.innerHTML=subjects.map(s=>'<option value="'+safe(s.id)+'" selected>'+safe(s.name)+'</option>').join('');
  }
  function renderClassList() {
    const pack=classListRows(), area=document.getElementById('clPreviewArea'), status=document.getElementById('clStatus');
    if(status)status.textContent=pack.learners.length+' student(s) · '+pack.subjects.length+' subject(s) · '+(pack.mode==='results'?'Submitted marks only; missing marks remain blank.':'');
    if(area)area.innerHTML=pack.learners.length?classListTableHtml(pack):'<p class="muted">Select a class with registered students to generate this list.</p>';
  }

  function reportCentreMarkup() {
    const grades = [...new Set(getClasses().map(x => x.grade).concat(getStudents().map(x => x.grade)).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true}));
    const design = loadDesign();
    return '<section class="panel" id="examPrintCentre"><h2>Reports & Printout</h2>' +
      '<p class="muted small">Prepare and print school records from one place. Choose a class, stream or pathway, preview records, then print or export them.</p>' +
      '<div class="fields"><div><label for="epGrade">Grade / class</label><select id="epGrade"><option value="">All available grades</option>'+grades.map(g=>'<option value="'+safe(g)+'">'+safe(g)+'</option>').join('')+'</select></div>' +
      '<div><label for="epStream">Stream</label><select id="epStream"><option value="">All streams</option></select></div>' +
      '<div><label for="epPathway">Senior School pathway</label><select id="epPathway"><option value="">All pathways</option>'+pathways.map(p=>'<option>'+safe(p)+'</option>').join('')+'</select></div>' +
      '<div><label for="epListType">Print selection</label><select id="epListType"><option value="both">Class and stream selection</option><option value="class">Whole class</option><option value="stream">Selected stream</option></select></div></div>' +
      '<div class="actions"><button type="button" id="epPreview">Preview student list</button><button type="button" id="epPrintList" class="secondary">Print list / Save PDF</button><button type="button" id="epExport" class="secondary">Export Excel-compatible CSV</button></div><p id="epCount" class="muted small">Choose a grade and stream to preview learners.</p><div id="epListPreview" class="tablewrap"></div></section>' +
      classListBuilderMarkup() + '<section class="panel" id="reportDesignPanel"><h2>School Report Card Designer</h2><p class="muted small">Separate designs are available for Primary (Grades 1–6), Junior School (Grades 7–9) and Senior School (Grades 10–12). Design preferences are saved in this browser for this school.</p>' +
      '<div class="fields"><div><label for="rdLevel">Report layout</label><select id="rdLevel"><option value="Primary">Primary · Grades 1–6</option><option value="Junior School">Junior School · Grades 7–9</option><option value="Senior School">Senior School · Grades 10–12</option></select></div>' +
      '<div><label for="rdTitle">Report heading</label><input id="rdTitle" value="'+safe(design.title || 'STUDENT PROGRESS REPORT')+'"></div>' +
      '<div><label for="rdColour">School theme colour</label><input id="rdColour" type="color" value="'+safe(design.colour || '#123d70')+'"></div>' +
      '<div><label for="rdFont">Font</label><select id="rdFont"><option value="Arial">Arial</option><option value="Georgia">Georgia</option><option value="Verdana">Verdana</option><option value="Times New Roman">Times New Roman</option></select></div></div>' +
      '<div class="fields"><div><label><input id="rdMarks" type="checkbox" '+(design.showMarks===false?'':'checked')+' style="width:auto"> Show marks</label></div><div><label><input id="rdGrades" type="checkbox" '+(design.showGrades===false?'':'checked')+' style="width:auto"> Show grades</label></div><div><label><input id="rdPosition" type="checkbox" '+(design.showPosition===false?'':'checked')+' style="width:auto"> Show class position</label></div><div><label><input id="rdComments" type="checkbox" '+(design.showComments===false?'':'checked')+' style="width:auto"> Include teacher comments</label></div></div>' +
      '<div class="actions"><button type="button" id="rdSave">Save this layout</button><button type="button" class="secondary" id="rdPrintSample">Preview / Print sample</button></div><p id="rdStatus" class="muted small">Each school can maintain a different layout for each education level.</p></section>';
  }
  reports = function () {
    const existing = originalReports();
    return profile && profile.role === 'administrator' ? existing.replace('Reports Centre', 'Reports & Printout') + reportCentreMarkup() : existing;
  };
  function selectedLearners() {
    const grade = document.getElementById('epGrade')?.value || '';
    const stream = document.getElementById('epStream')?.value || '';
    const pathway = document.getElementById('epPathway')?.value || '';
    const type = document.getElementById('epListType')?.value || 'both';
    return getStudents().filter(s => (!grade || String(s.grade) === grade) &&
      (type === 'class' || !stream || String(s.stream || '') === stream) &&
      (type !== 'stream' || !stream || String(s.stream || '') === stream) &&
      (!pathway || String(s.pathway || '') === pathway))
      .sort((a,b)=>String(a.full_name || a.name || '').localeCompare(String(b.full_name || b.name || '')));
  }
  function updateStreams() {
    const grade = document.getElementById('epGrade')?.value || '';
    const select = document.getElementById('epStream');
    if (!select) return;
    const current = select.value;
    const streams = [...new Set(getClasses().filter(c=>!grade || String(c.grade)===grade).map(c=>c.stream).concat(getStudents().filter(s=>!grade || String(s.grade)===grade).map(s=>s.stream)).filter(Boolean))].sort();
    select.innerHTML = '<option value="">All streams</option>' + streams.map(x=>'<option value="'+safe(x)+'">'+safe(x)+'</option>').join('');
    if (streams.includes(current)) select.value = current;
  }
  function renderList() {
    const rows = selectedLearners();
    const preview = document.getElementById('epListPreview');
    const count = document.getElementById('epCount');
    if (count) count.textContent = rows.length + ' learner(s) match the selected class, stream and pathway.';
    if (preview) preview.innerHTML = rows.length ? '<table><thead><tr><th>No.</th><th>Admission number</th><th>Student name</th><th>Grade</th><th>Stream</th><th>Pathway</th></tr></thead><tbody>' + rows.map((s,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(s.admission_number || s.admission_no || '')+'</td><td>'+safe(s.full_name || s.name || '')+'</td><td>'+safe(s.grade || '')+'</td><td>'+safe(s.stream || '')+'</td><td>'+safe(s.pathway || '')+'</td></tr>').join('') + '</tbody></table>' : '<p class="muted">No learners match these filters.</p>';
  }
  function printDocument(title, body, design) {
    const w = window.open('', '_blank');
    if (!w) { alert('Allow pop-ups to print reports.'); return; }
    const logo = logoUrl();
    w.document.write('<!doctype html><html><head><title>'+safe(title)+'</title><style>@page{size:A4;margin:14mm}body{font-family:'+JSON.stringify(design.font || 'Arial')+';color:#17243a}h1,h2{color:'+safe(design.colour || '#123d70')+'}header{display:flex;align-items:center;gap:16px;border-bottom:3px solid '+safe(design.colour || '#123d70')+';padding-bottom:12px;margin-bottom:18px}header img{max-width:85px;max-height:85px;object-fit:contain}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #9aa8b8;padding:7px;text-align:left;font-size:11px}th{background:#edf2f7}.sign{margin-top:45px;display:flex;justify-content:space-between}.sign span{border-top:1px solid #333;padding-top:6px;width:35%}@media print{button{display:none}}</style></head><body><header>'+(logo?'<img src="'+safe(logo)+'">':'')+'<div><h1>'+safe(schoolName())+'</h1><h2>'+safe(title)+'</h2></div></header>'+body+'</body></html>');
    w.document.close(); w.focus(); setTimeout(()=>w.print(),350);
  }
  function exportCsv() {
    const rows = selectedLearners();
    const values = [['Admission number','Student name','Grade','Stream','Pathway'], ...rows.map(s=>[s.admission_number || s.admission_no || '',s.full_name || s.name || '',s.grade || '',s.stream || '',s.pathway || ''])];
    const csv = values.map(row=>row.map(v=>'"'+String(v ?? '').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const blob = new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='school-class-stream-register.csv'; a.click(); URL.revokeObjectURL(url);
  }
  document.addEventListener('change', e => {
    if (e.target?.id === 'epGrade') { updateStreams(); renderList(); }

    if (e.target?.id === 'clGrade') updateClassListFilters();
    if (['clGrade','clStream','clMode','clExam','clSubjects','clShowMarks','clShowGrades','clShowAverage','clShowMeanGrade','clShowPosition'].includes(e.target?.id)) renderClassList();
    if (['epStream','epPathway','epListType'].includes(e.target?.id)) renderList();
    if (e.target?.id === 'rdLevel') {
      const d=loadDesign(), v=d[e.target.value] || {};
      ['rdTitle','rdColour','rdFont'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=v[id] || (id==='rdTitle'?'STUDENT PROGRESS REPORT':id==='rdColour'?'#123d70':'Arial')});
    }
  });
  document.addEventListener('click', e => {
    const id=e.target?.id;
    if (id==='epPreview') renderList();

    if(id==='clPreview') renderClassList();
    if(id==='clPrint'){
      const pack=classListRows(), body='<p><b>Class:</b> '+safe(pack.grade)+' &nbsp; <b>Stream:</b> '+safe(pack.stream||'All')+' &nbsp; <b>Examination:</b> '+safe((data.exams||[]).find(x=>String(x.id)===pack.examId)?.name||'Not selected')+'</p>'+classListTableHtml(pack);
      printDocument('Class List',body,loadDesign());
    }
    if(id==='clCsv'){
      const pack=classListRows(), temp=document.createElement('div');temp.innerHTML=classListTableHtml(pack);
      const values=[...temp.querySelectorAll('tr')].map(tr=>[...tr.querySelectorAll('th,td')].map(td=>td.textContent));
      const csv=values.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');
      const blob=new Blob(['\\ufeff'+csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='class-list-'+(pack.grade||'class')+'.csv';a.click();URL.revokeObjectURL(url);
    }

    if (id==='epPrintList') {
      const rows=selectedLearners(), body='<p><b>Grade:</b> '+safe(document.getElementById('epGrade')?.value || 'All')+' &nbsp; <b>Stream:</b> '+safe(document.getElementById('epStream')?.value || 'All')+' &nbsp; <b>Pathway:</b> '+safe(document.getElementById('epPathway')?.value || 'All')+'</p><table><thead><tr><th>No.</th><th>Admission no.</th><th>Student</th><th>Grade</th><th>Stream</th><th>Pathway</th></tr></thead><tbody>'+rows.map((s,i)=>'<tr><td>'+(i+1)+'</td><td>'+safe(s.admission_number||s.admission_no||'')+'</td><td>'+safe(s.full_name||s.name||'')+'</td><td>'+safe(s.grade||'')+'</td><td>'+safe(s.stream||'')+'</td><td>'+safe(s.pathway||'')+'</td></tr>').join('')+'</tbody></table>';
      printDocument('Class and Stream Student Register',body,loadDesign());
    }
    if (id==='epExport') exportCsv();
    if (id==='rdSave') {
      const levelName=document.getElementById('rdLevel')?.value || 'Primary', d=loadDesign();
      d[levelName]={rdTitle:document.getElementById('rdTitle')?.value || 'STUDENT PROGRESS REPORT',rdColour:document.getElementById('rdColour')?.value || '#123d70',rdFont:document.getElementById('rdFont')?.value || 'Arial'};
      d.title=d[levelName].rdTitle; d.colour=d[levelName].rdColour; d.font=d[levelName].rdFont;
      d.showMarks=document.getElementById('rdMarks')?.checked; d.showGrades=document.getElementById('rdGrades')?.checked; d.showPosition=document.getElementById('rdPosition')?.checked; d.showComments=document.getElementById('rdComments')?.checked;
      const ok=saveDesign(d), status=document.getElementById('rdStatus'); if(status)status.textContent=ok?'Layout saved in this browser for this school.':'Could not save layout in this browser.';
    }
    if (id==='rdPrintSample') {
      const d=loadDesign(), title=document.getElementById('rdTitle')?.value || 'STUDENT PROGRESS REPORT', colour=document.getElementById('rdColour')?.value || '#123d70', font=document.getElementById('rdFont')?.value || 'Arial';
      printDocument(title,'<p><b>Student:</b> Sample learner &nbsp; <b>Grade:</b> Sample grade &nbsp; <b>Stream:</b> Sample stream</p><table><thead><tr><th>Learning area / Subject</th><th>Marks</th><th>Grade</th><th>Teacher comment</th></tr></thead><tbody><tr><td>Sample subject</td><td>'+(document.getElementById('rdMarks')?.checked?'—':'')+'</td><td>'+(document.getElementById('rdGrades')?.checked?'—':'')+'</td><td>'+(document.getElementById('rdComments')?.checked?'—':'')+'</td></tr></tbody></table><p>'+(document.getElementById('rdPosition')?.checked?'Class position: —':'')+'</p><div class="sign"><span>Class teacher</span><span>Headteacher</span></div>',{...d,colour,font});
    }
  });
})();