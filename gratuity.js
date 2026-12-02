/* ============================================================
   GRATUITY  (role: gratuity + admin)
   Ek hi user sab employees ka hisaab rakhta hai.
   Har month ki salary ka GRAT_PCT% gratuity mein jata hai.
   Tables: gratuity_employees, gratuity_entries, gratuity_payouts
============================================================ */
const GRAT_PCT = 20;                       // fixed: salary ka 20%
const GRAT_PAY_MODES = ['Cash','Bank Transfer','Asset','Other'];
const GRAT_TERMS = pct => [
  pct+'% of your monthly salary is deposited into your gratuity account. The accumulated amount is paid at the end of each year in cash, by bank transfer, or in the form of an asset.',
  'If you leave the company during the year, your accumulated gratuity will be paid to you in all cases, but only at the end of the year, at the same time it is paid to other employees. It will not be paid earlier.',
  'Any benefits given along with the gratuity at year end are for active employees only. An employee who has left the company will not receive these benefits, as they are no longer an active employee under the contract.',
];
let gratEmp = [], gratEnt = [], gratPay = [];

const gMonthLabel = m => { if(!m) return ''; const [y,mm]=String(m).split('-'); const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']; return (MN[Number(mm)-1]||mm)+' '+y; };
const gToday = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }; // local (PKT) date
const gThisMonth = () => gToday().slice(0,7);
const gCalc = (sal,on=true) => on ? Math.round((Number(sal)||0) * GRAT_PCT / 100) : 0;
const gEmpName = id => (gratEmp.find(e=>e.id===id)||{}).name || '?';

async function pageGratuity(){
  const isAdmin = ME.role==='admin';
  const yNow = new Date().getFullYear();
  $('view').innerHTML = `<div class="page-title">\u{1F381} Gratuity</div>
    <div class="page-sub">Har employee ki monthly salary ka <b>${GRAT_PCT}%</b> gratuity mein jama hota hai. Saal ke end par payout (cash / bank / asset).</div>
    <div class="cards" id="grCards"></div>
    <div class="toolbar">
      <select id="grYear" style="max-width:150px" onchange="renderGratuity()">
        <option value="all">All years</option>
        ${[yNow+1,yNow,yNow-1,yNow-2].map(y=>`<option value="${y}" ${y===yNow?'selected':''}>${y}</option>`).join('')}
      </select>
      <select id="grEmpF" style="max-width:220px" onchange="renderGratuity()"></select>
      <input class="grow" id="grSearch" placeholder="Search notes..." oninput="renderGratuity()">
    </div>
    <div class="toolbar">
      <button class="btn" onclick="gratBulkModal()">\u{1F4C5} Month ki salaries daalein</button>
      <button class="btn ghost" onclick="gratEntryModal()">+ Single salary entry</button>
      <button class="btn gold" onclick="gratPayModal()">\u{1F4B8} Payout</button>
      <button class="btn ghost" onclick="gratEmpModal()">\u{1F464} + Add Employee</button>
      ${isAdmin?`<button class="btn ghost" onclick="csvGratuity()">⬇ CSV</button>`:''}
    </div>
    <div class="panel"><h3>\u{1F4B0} Monthly Payment Sheet</h3>
      <div class="toolbar" style="margin-bottom:10px">
        <div class="field" style="margin:0"><label>Month</label><input id="psMonth" type="month" onchange="renderPaySheet()" style="max-width:180px"></div>
        <button class="btn gold" onclick="paySheetPdf()">\u2B07 Payment Sheet PDF</button>
        <button class="btn ghost" onclick="paySheetCsv()">\u2B07 CSV</button>
        <span id="psPaidBtn"></span>
      </div>
      <div class="cards" id="psCards"></div>
      <div id="psTable"></div></div>
    <div class="panel"><h3>\u{1F465} Employees — balance</h3><div id="grEmpTable"></div></div>
    <div class="panel" style="padding:0"><div id="grLedger"></div></div>`;
  await loadGratuity();
}

async function loadGratuity(){
  const [{data:e},{data:n},{data:p}] = await Promise.all([
    sb.from('gratuity_employees').select('*').order('name'),
    sb.from('gratuity_entries').select('*').order('month',{ascending:false}),
    sb.from('gratuity_payouts').select('*').order('pay_date',{ascending:false})]);
  gratEmp=e||[]; gratEnt=n||[]; gratPay=p||[];
  const f=$('grEmpF'); if(f){ const cur=f.value;
    f.innerHTML='<option value="">\u{1F464} All employees</option>'+gratEmp.map(x=>`<option value="${x.id}">${esc(x.name)}${x.active?'':' (left)'}</option>`).join('');
    f.value=cur||''; }
  const pm=$('psMonth'); if(pm && !pm.value){ const latest=gratEnt.map(x=>x.month).sort().pop(); pm.value=latest||gThisMonth(); }
  renderGratuity(); renderPaySheet();
}

/* ---- Monthly payment sheet (admin + gratuity user) ---- */
function paySheetRows(m){
  const rows=gratEnt.filter(x=>x.month===m).map(x=>{ const e=gratEmp.find(z=>z.id===x.employee_id)||{};
    return {entry:x, name:e.name||'?', cnic:e.cnic||'', salary:Number(x.salary||0), on:Number(x.pct)>0, gr:Number(x.amount||0), pay:Number(x.salary||0)-Number(x.amount||0), paid:x.salary_paid_on||null}; })
    .sort((a,b)=>a.name.localeCompare(b.name));
  const missing=gratEmp.filter(e=>e.active && !gratEnt.some(x=>x.employee_id===e.id&&x.month===m));
  return {rows,missing};
}
function renderPaySheet(){
  if(!$('psTable')) return;
  const isAdmin=ME.role==='admin'; const m=$('psMonth').value;
  const {rows,missing}=paySheetRows(m);
  const tS=rows.reduce((s,r)=>s+r.salary,0), tG=rows.reduce((s,r)=>s+r.gr,0), tP=rows.reduce((s,r)=>s+r.pay,0);
  const unpaid=rows.filter(r=>!r.paid);
  $('psCards').innerHTML=card('Employees ('+gMonthLabel(m)+')',String(rows.length),'gd')+card('Total salary',pkr(tS),'')+
    card('Gratuity (account mein)',pkr(tG),'g')+card('Total payable (employees ko)',pkr(tP),'r');
  $('psPaidBtn').innerHTML = isAdmin && unpaid.length ? `<button class="btn" onclick="paySheetMarkPaid()">\u2705 Mark ${gMonthLabel(m)} as PAID (${unpaid.length})</button>` : (rows.length&&!unpaid.length?'<span class="pill paid">\u2705 Is month sab paid</span>':'');
  $('psTable').innerHTML = (rows.length?`<table><thead><tr><th>#</th><th>Employee</th><th>CNIC</th><th>Salary</th><th>Gratuity</th><th>Payable</th><th>Status</th><th></th></tr></thead><tbody>
    ${rows.map((r,i)=>`<tr><td>${i+1}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.cnic)||'-'}</td><td>${pkr(r.salary)}</td>
      <td>${r.on?`<span style="color:var(--green2)">${pkr(r.gr)}</span>`:'<span class="pill pending">OFF</span>'}</td>
      <td style="font-weight:700">${pkr(r.pay)}</td>
      <td>${r.paid?`<span class="pill paid">Paid ${r.paid}</span>`:'<span class="pill pending">Pending</span>'}</td>
      <td style="text-align:right;white-space:nowrap"><button class="btn gold sm" onclick="gratInvoice(['${r.entry.id}'])">\u{1F9FE} Invoice</button></td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="3" style="font-weight:700">TOTAL</td><td style="font-weight:700">${pkr(tS)}</td><td style="font-weight:700;color:var(--green2)">${pkr(tG)}</td><td style="font-weight:700;color:#fca5a5">${pkr(tP)}</td><td colspan="2"></td></tr></tfoot></table>`
    :'<div class="empty">Is month ki abhi koi salary entry nahi.</div>')
    + (missing.length?`<div style="margin-top:8px;font-size:13px;color:#fbbf24">\u26A0 Is month ki entry baqi hai: ${missing.map(e=>esc(e.name)).join(', ')}</div>`:'');
}
async function paySheetMarkPaid(){
  const m=$('psMonth').value; const ids=paySheetRows(m).rows.filter(r=>!r.paid).map(r=>r.entry.id);
  if(!ids.length) return;
  if(!confirm(gMonthLabel(m)+' ki '+ids.length+' salaries ko PAID mark karein?')) return;
  const r=await sb.from('gratuity_entries').update({salary_paid_on:gToday()}).in('id',ids);
  if(r.error){alert(r.error.message);return;}
  logAct('Gratuity month paid',gMonthLabel(m)+' — '+ids.length+' employees');
  loadGratuity();
}
function paySheetCsv(){
  const m=$('psMonth').value; const {rows}=paySheetRows(m);
  csvDl('payment-sheet-'+m,rows.map(r=>({employee:r.name,cnic:r.cnic,month:m,salary:r.salary,gratuity:r.on?r.gr:'OFF',payable:r.pay,status:r.paid?'Paid '+r.paid:'Pending'})),
    ['employee','cnic','month','salary','gratuity','payable','status']);
}
function paySheetPdf(){
  const m=$('psMonth').value; const {rows,missing}=paySheetRows(m);
  if(!rows.length){alert('Is month ki koi entry nahi.');return;}
  const R=n=>'Rs '+(Number(n)||0).toLocaleString('en-US');
  const tS=rows.reduce((s,r)=>s+r.salary,0), tG=rows.reduce((s,r)=>s+r.gr,0), tP=rows.reduce((s,r)=>s+r.pay,0);
  const {jsPDF}=window.jspdf; const doc=new jsPDF();
  doc.setFillColor(15,23,42); doc.rect(0,0,210,26,'F'); doc.setTextColor(255,255,255);
  doc.setFontSize(17); doc.text('SALARY PAYMENT SHEET',14,12); doc.setFontSize(10); doc.text('Majid Ali  |  Prop Firm CRM',14,20);
  doc.text('Month: '+gMonthLabel(m),196,12,{align:'right'}); doc.text('Generated: '+gToday(),196,20,{align:'right'});
  doc.setTextColor(0);
  doc.autoTable({startY:32,theme:'grid',headStyles:{fillColor:[15,23,42]},styles:{fontSize:10,cellPadding:2.5},
    columnStyles:{3:{halign:'right'},4:{halign:'right'},5:{halign:'right',fontStyle:'bold'}},
    head:[['#','Employee','CNIC','Gross salary','Gratuity ('+GRAT_PCT+'%)','Amount to pay','Status']],
    body:rows.map((r,i)=>[i+1,r.name,r.cnic||'-',R(r.salary),r.on?R(r.gr):'OFF',R(r.pay),r.paid?'Paid':'Pending']),
    foot:[['','TOTAL','',R(tS),R(tG),R(tP),'']],footStyles:{fillColor:[22,163,74],textColor:255,fontStyle:'bold'}});
  let y=doc.lastAutoTable.finalY+10;
  doc.setFontSize(12); doc.setFont(undefined,'bold'); doc.text('Total amount to be paid to employees: '+R(tP),14,y); doc.setFont(undefined,'normal');
  doc.setFontSize(10); y+=6; doc.text('Gratuity retained this month: '+R(tG)+'   |   Employees: '+rows.length,14,y);
  if(missing.length){ y+=7; doc.setTextColor(180,83,9); doc.text(doc.splitTextToSize('Salary not entered yet for: '+missing.map(e=>e.name).join(', '),182),14,y); doc.setTextColor(0); }
  doc.line(14,270,80,270); doc.text('Prepared by',14,275); doc.line(130,270,196,270); doc.text('Approved by (Admin)',130,275);
  doc.save('payment-sheet-'+m+'.pdf'); logAct('Payment sheet PDF',gMonthLabel(m));
}

function renderGratuity(){
  if(!$('grCards')) return;
  const isAdmin = ME.role==='admin';
  const yr = ($('grYear')||{}).value||'all';
  const emp = ($('grEmpF')||{}).value||'';
  const q = (($('grSearch')||{}).value||'').toLowerCase();
  const inYr = d => yr==='all' || String(d||'').slice(0,4)===yr;
  const ents = gratEnt.filter(x=>inYr(x.month) && (!emp||x.employee_id===emp) && ((x.notes||'')+' '+gEmpName(x.employee_id)).toLowerCase().includes(q));
  const pays = gratPay.filter(x=>inYr(x.pay_date) && (!emp||x.employee_id===emp) && ((x.notes||'')+' '+(x.asset_desc||'')+' '+gEmpName(x.employee_id)).toLowerCase().includes(q));
  const tSal = ents.reduce((s,x)=>s+Number(x.salary||0),0);
  const tGr  = ents.reduce((s,x)=>s+Number(x.amount||0),0);
  const tPay = pays.reduce((s,x)=>s+Number(x.amount||0),0);
  $('grCards').innerHTML =
    card('Active employees',String(gratEmp.filter(x=>x.active).length),'gd') +
    card('Gratuity jama'+(yr==='all'?'':' ('+yr+')'),pkr(tGr),'g') +
    card('Payout diya',pkr(tPay),'r') +
    card('Balance (dena baqi)',pkr(tGr-tPay),(tGr-tPay)>=0?'gd':'r');

  // per-employee table (selected year + all-time balance)
  const rows = gratEmp.filter(x=>!emp||x.id===emp).map(x=>{
    const eAll=gratEnt.filter(r=>r.employee_id===x.id), pAll=gratPay.filter(r=>r.employee_id===x.id);
    const eY=eAll.filter(r=>inYr(r.month)), pY=pAll.filter(r=>inYr(r.pay_date));
    const sum=(a,k)=>a.reduce((s,r)=>s+Number(r[k]||0),0);
    const last=eAll.slice().sort((a,b)=>String(b.month).localeCompare(String(a.month)))[0];
    return {x, months:eY.length, grY:sum(eY,'amount'), payY:sum(pY,'amount'), bal:sum(eAll,'amount')-sum(pAll,'amount'), lastSal:last?last.salary:null};
  });
  $('grEmpTable').innerHTML = rows.length ? `<table><thead><tr>
      <th>Employee</th><th>Joining</th><th>Last salary</th><th>Months${yr==='all'?'':' ('+yr+')'}</th><th>Gratuity${yr==='all'?'':' ('+yr+')'}</th><th>Paid${yr==='all'?'':' ('+yr+')'}</th><th>Total balance</th><th></th></tr></thead><tbody>
    ${rows.map(r=>`<tr>
      <td><b>${esc(r.x.name)}</b>${r.x.cnic?`<div style="font-size:11px;color:var(--muted)">CNIC: ${esc(r.x.cnic)}</div>`:''}${r.x.active?'':' <span class="pill pending">left</span>'}${r.x.notes?`<div style="font-size:11px;color:var(--muted)">${esc(r.x.notes)}</div>`:''}</td>
      <td>${r.x.joining_date||'-'}</td>
      <td>${r.lastSal!=null?pkr(r.lastSal):'-'}</td>
      <td>${r.months}</td>
      <td style="color:var(--green2);font-weight:600">${pkr(r.grY)}</td>
      <td style="color:#fca5a5">${pkr(r.payY)}</td>
      <td style="font-weight:700;color:${r.bal>=0?'var(--green2)':'#fca5a5'}">${pkr(r.bal)}</td>
      <td style="text-align:right;white-space:nowrap">
        <button class="btn ghost sm" onclick="gratStatement('${r.x.id}')">Statement</button>
        <button class="btn ghost sm" onclick='gratEmpModal(${JSON.stringify(r.x).replace(/'/g,"&#39;")})'>Edit</button></td></tr>`).join('')}
    </tbody></table>` : '<div class="empty">Abhi koi employee nahi. "+ Add Employee" se shuru karein.</div>';

  // ledger: salary entries + payouts, newest first
  const merged = [...ents.map(x=>({t:'e',d:String(x.month||'')+'-31',x})), ...pays.map(x=>({t:'p',d:String(x.pay_date||''),x}))]
    .sort((a,b)=>b.d.localeCompare(a.d));
  $('grLedger').innerHTML = merged.length ? `<table><thead><tr>
      <th>Month / Date</th><th>Employee</th><th>Salary</th><th>Gratuity (${GRAT_PCT}%)</th><th>Payable (employee ko)</th><th>Payout</th><th>Notes</th><th></th></tr></thead><tbody>
    ${merged.map(r=>{
      if(r.t==='p'){ const p=r.x; return `<tr style="background:rgba(239,68,68,.07)">
        <td>${p.pay_date||''}${entryMeta(p,'pay_date')}</td><td>${esc(gEmpName(p.employee_id))}</td><td>-</td><td>-</td><td>-</td>
        <td style="color:#fca5a5;font-weight:700">− ${pkr(p.amount)} <span style="font-size:11px;color:var(--muted)">${esc(p.mode||'')}</span></td>
        <td>${esc([p.asset_desc,p.notes].filter(Boolean).join(' — '))}</td>
        <td style="text-align:right;white-space:nowrap">${isAdmin?`<button class="btn danger sm" onclick="delRow('gratuity_payouts','${p.id}',loadGratuity)">Del</button>`:''}</td></tr>`; }
      const x=r.x; return `<tr>
        <td>${gMonthLabel(x.month)}${entryMeta(x,'created_at')}</td><td>${esc(gEmpName(x.employee_id))}</td>
        <td>${pkr(x.salary)}</td>
        <td>${Number(x.pct)>0?`<span style="color:var(--green2);font-weight:700">+ ${pkr(x.amount)}</span>${Number(x.pct)!==GRAT_PCT?` <span style="font-size:11px;color:var(--muted)">(${x.pct}%)</span>`:''}`:'<span class="pill pending">OFF</span>'}</td>
        <td style="font-weight:600">${pkr(Number(x.salary||0)-Number(x.amount||0))}</td>
        <td>-</td><td>${esc(x.notes||'')}</td>
        <td style="text-align:right;white-space:nowrap">
          <button class="btn gold sm" onclick="gratInvoice(['${x.id}'])">\u{1F9FE} Invoice</button>
          <button class="btn ghost sm" onclick='gratEntryModal(${JSON.stringify(x).replace(/'/g,"&#39;")})'>Edit</button>
          ${isAdmin?`<button class="btn danger sm" onclick="delRow('gratuity_entries','${x.id}',loadGratuity)">Del</button>`:''}</td></tr>`;
    }).join('')}
    </tbody><tfoot>
      <tr><td colspan="2" style="font-weight:700">Total (shown)</td><td style="font-weight:700">${pkr(tSal)}</td>
        <td style="font-weight:700;color:var(--green2)">+ ${pkr(tGr)}</td><td style="font-weight:700">${pkr(tSal-tGr)}</td><td style="font-weight:700;color:#fca5a5">− ${pkr(tPay)}</td><td colspan="2"></td></tr>
    </tfoot></table>` : '<div class="empty">Is filter mein koi entry nahi.</div>';
}

/* ---- employees ---- */
function gratEmpModal(x){
  x=x||{}; const ed=!!x.id;
  openModal(`<h3>${ed?'Edit':'Add'} Employee</h3>
    <div class="row"><div class="field" style="flex:1"><label>Naam *</label><input id="ge_name" value="${esc(x.name||'')}"></div>
      <div class="field" style="flex:1"><label>CNIC</label><input id="ge_cnic" placeholder="12345-1234567-1" value="${esc(x.cnic||'')}"></div></div>
    <div class="row"><div class="field" style="flex:1"><label>Joining date</label><input id="ge_join" type="date" value="${x.joining_date||''}"></div>
      <div class="field" style="flex:1"><label>Status</label><select id="ge_active">
        <option value="1" ${x.active!==false?'selected':''}>Active</option><option value="0" ${x.active===false?'selected':''}>Left (chhod gaya)</option></select></div></div>
    <div class="field"><label>Notes (designation, phone, etc.)</label><textarea id="ge_notes" rows="2">${esc(x.notes||'')}</textarea></div>
    <div class="row" style="justify-content:flex-end">
      <button class="btn ghost" onclick="closeModal()">Cancel</button>
      <button class="btn" id="ge_save" onclick="saveGratEmp('${x.id||''}')">Save</button></div>`);
}
async function saveGratEmp(id){
  const rec={name:$('ge_name').value.trim(), cnic:$('ge_cnic').value.trim()||null, joining_date:$('ge_join').value||null, active:$('ge_active').value==='1', notes:$('ge_notes').value.trim()};
  if(!rec.name){alert('Naam zaroori hai');return;}
  const btn=$('ge_save'); btn.disabled=true; btn.textContent='Saving...';
  let r; if(id) r=await sb.from('gratuity_employees').update(rec).eq('id',id);
  else { rec.created_by=ME.id; r=await sb.from('gratuity_employees').insert(rec); }
  if(r.error){alert(r.error.message);btn.disabled=false;btn.textContent='Save';return;}
  logAct(id?'Update gratuity employee':'Add gratuity employee',rec.name);
  closeModal(); loadGratuity();
}

/* ---- single salary entry ---- */
function gratEntryModal(x){
  x=x||{}; const ed=!!x.id;
  const act=gratEmp.filter(e=>e.active||e.id===x.employee_id);
  if(!act.length){alert('Pehle "+ Add Employee" se employee add karein.');return;}
  openModal(`<h3>${ed?'Edit':'Add'} Salary Entry</h3>
    <div class="row"><div class="field" style="flex:1"><label>Employee *</label><select id="gn_emp" ${ed?'disabled':''}>
        <option value="">Select...</option>${act.map(e=>`<option value="${e.id}" ${x.employee_id===e.id?'selected':''}>${esc(e.name)}</option>`).join('')}</select></div>
      <div class="field" style="flex:1"><label>Month *</label><input id="gn_month" type="month" value="${x.month||gThisMonth()}" ${ed?'disabled':''}></div></div>
    <div class="field"><label>Is month ki salary (PKR) *</label>
      <input id="gn_sal" type="number" step="1" value="${x.salary!=null?x.salary:''}" oninput="gratEntryCalc()"></div>
    <label style="display:flex;align-items:center;gap:8px;margin:4px 0 10px;font-size:14px;color:var(--text,inherit);cursor:pointer">
      <input id="gn_on" type="checkbox" style="width:auto" ${ed?(Number(x.pct)>0?'checked':''):'checked'} onchange="gratEntryCalc()">
      <b>Gratuity ON</b> <span style="color:var(--muted);font-size:12px">(OFF = is month gratuity nahi kategi, poori salary employee ko)</span></label>
    <div class="cards" id="gn_calc" style="margin-bottom:8px"></div>
    <div class="field"><label>Notes</label><textarea id="gn_notes" rows="2">${esc(x.notes||'')}</textarea></div>
    <div class="row" style="justify-content:flex-end">
      <button class="btn ghost" onclick="closeModal()">Cancel</button>
      <button class="btn" id="gn_save" onclick="saveGratEntry('${x.id||''}')">Save</button></div>`);
  gratEntryCalc();
}
function gratEntryCalc(){
  const sal=Number($('gn_sal').value||0), on=$('gn_on').checked, g=gCalc(sal,on);
  $('gn_calc').innerHTML=card('Gratuity '+(on?'('+GRAT_PCT+'%)':'OFF'),pkr(g),on?'g':'')+card('Payable (employee ko)',pkr(sal-g),'gd');
}
async function saveGratEntry(id){
  const sal=Number($('gn_sal').value||0);
  const on=$('gn_on').checked;
  const rec={salary:sal, pct:on?GRAT_PCT:0, amount:gCalc(sal,on), notes:$('gn_notes').value.trim(), updated_at:new Date().toISOString()};
  if(!(sal>0)){alert('Salary likhein');return;}
  if(!id){ rec.employee_id=$('gn_emp').value; rec.month=$('gn_month').value; rec.created_by=ME.id;
    if(!rec.employee_id||!rec.month){alert('Employee aur month select karein');return;} }
  const btn=$('gn_save'); btn.disabled=true; btn.textContent='Saving...';
  const r = id ? await sb.from('gratuity_entries').update(rec).eq('id',id).select() : await sb.from('gratuity_entries').insert(rec).select();
  if(r.error){ alert(/duplicate|unique/i.test(r.error.message)?'Is employee ki is month ki entry pehle se hai — usay Edit karein.':r.error.message); btn.disabled=false; btn.textContent='Save'; return; }
  logAct(id?'Update gratuity entry':'Add gratuity entry',gEmpName(rec.employee_id||(gratEnt.find(e=>e.id===id)||{}).employee_id)+' '+pkr(rec.amount));
  closeModal(); await loadGratuity();
  const saved=(r.data||[]).map(x=>x.id); if(saved.length) gratInvoice(saved);
}

/* ---- bulk: ek month mein sab employees ---- */
function gratBulkModal(){
  const act=gratEmp.filter(e=>e.active);
  if(!act.length){alert('Pehle "+ Add Employee" se employees add karein.');return;}
  const m=gThisMonth();
  openModal(`<h3>\u{1F4C5} Month ki salaries</h3>
    <div class="field" style="max-width:220px"><label>Month *</label><input id="gb_month" type="month" value="${m}" onchange="gratBulkFill()"></div>
    <label style="display:flex;align-items:center;gap:8px;margin:2px 0 8px;cursor:pointer"><input id="gb_on_all" type="checkbox" style="width:auto" checked onchange="document.querySelectorAll('.gb_on').forEach(c=>c.checked=this.checked);gratBulkTot()"> <b>Is month sab ki Gratuity ON</b></label>
    <div style="font-size:12px;color:var(--muted);margin-bottom:8px">Har employee ki <b>is month ki salary</b> likhein — har month alag ho sakti hai (pichli salary sirf sahulat ke liye bhari hai, badal dein). Khali chhorein to us ki entry nahi banegi. Gratuity ON = ${GRAT_PCT}% katega; OFF = poori salary employee ko.</div>
    <div id="gb_rows" style="max-height:50vh;overflow:auto"></div>
    <div class="row" style="justify-content:space-between;align-items:center;margin-top:10px">
      <div>Total gratuity: <b id="gb_tot" style="color:var(--green2)">Rs 0</b> &nbsp;|&nbsp; Total payable: <b id="gb_pay">Rs 0</b></div>
      <div><button class="btn ghost" onclick="closeModal()">Cancel</button>
      <button class="btn" id="gb_save" onclick="saveGratBulk()">Save all</button></div></div>`);
  gratBulkFill();
}
function gratBulkFill(){
  const m=$('gb_month').value; const act=gratEmp.filter(e=>e.active);
  $('gb_rows').innerHTML=`<table><thead><tr><th>Employee</th><th>Salary (PKR)</th><th>Gratuity ON</th><th>Gratuity</th><th>Payable</th><th></th></tr></thead><tbody>
    ${act.map(e=>{
      const done=gratEnt.find(r=>r.employee_id===e.id&&r.month===m);
      const last=gratEnt.filter(r=>r.employee_id===e.id).sort((a,b)=>String(b.month).localeCompare(String(a.month)))[0];
      return `<tr><td>${esc(e.name)}</td>
        <td>${done?pkr(done.salary):`<input class="gb_sal" data-emp="${e.id}" type="number" step="1" style="max-width:140px" value="${last?last.salary:''}" oninput="gratBulkTot()">`}</td>
        <td>${done?(Number(done.pct)>0?'ON':'OFF'):`<input class="gb_on" data-emp="${e.id}" type="checkbox" style="width:auto" ${($('gb_on_all')||{}).checked===false?'':'checked'} onchange="gratBulkTot()">`}</td>
        <td class="gb_gr">${done?pkr(done.amount):''}</td>
        <td class="gb_net">${done?pkr(Number(done.salary||0)-Number(done.amount||0)):''}</td>
        <td style="font-size:11px;color:var(--muted)">${done?'✅ pehle se hai':''}</td></tr>`;}).join('')}
    </tbody></table>`;
  gratBulkTot();
}
function gratBulkTot(){
  let t=0,p=0; document.querySelectorAll('.gb_sal').forEach(i=>{const tr=i.closest('tr'); const on=tr.querySelector('.gb_on').checked; const g=gCalc(i.value,on); const sal=Number(i.value||0);
    t+=g; p+=sal-g; tr.querySelector('.gb_gr').textContent=i.value?(on?pkr(g):'OFF'):''; tr.querySelector('.gb_net').textContent=i.value?pkr(sal-g):'';});
  $('gb_tot').textContent=pkr(t); $('gb_pay').textContent=pkr(p);
}
async function saveGratBulk(){
  const m=$('gb_month').value; if(!m){alert('Month select karein');return;}
  const recs=[...document.querySelectorAll('.gb_sal')].filter(i=>Number(i.value)>0).map(i=>({
    employee_id:i.dataset.emp, month:m, salary:Number(i.value), ...(on=>({pct:on?GRAT_PCT:0, amount:gCalc(i.value,on)}))(i.closest('tr').querySelector('.gb_on').checked), created_by:ME.id}));
  if(!recs.length){alert('Koi salary nahi likhi');return;}
  const btn=$('gb_save'); btn.disabled=true; btn.textContent='Saving...';
  const r=await sb.from('gratuity_entries').insert(recs).select();
  if(r.error){alert(/duplicate|unique/i.test(r.error.message)?'Kisi employee ki is month ki entry pehle se hai. Page refresh karke dobara try karein.':r.error.message);btn.disabled=false;btn.textContent='Save all';return;}
  logAct('Add gratuity month',gMonthLabel(m)+' — '+recs.length+' employees, '+pkr(recs.reduce((s,x)=>s+x.amount,0)));
  closeModal(); await loadGratuity();
  const saved=(r.data||[]).map(x=>x.id); if(saved.length) gratInvoice(saved);
}

/* ---- payout (saal ke end par / jab bhi) ---- */
function gratPayModal(){
  if(!gratEmp.length){alert('Pehle employee add karein.');return;}
  openModal(`<h3>\u{1F4B8} Gratuity Payout</h3>
    <div class="row"><div class="field" style="flex:1"><label>Employee *</label><select id="gp_emp" onchange="gratPayBal()">
        <option value="">Select...</option>${gratEmp.map(e=>`<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select>
        <div id="gp_bal" style="font-size:12px;color:var(--muted);margin-top:4px"></div></div>
      <div class="field" style="flex:1"><label>Date *</label><input id="gp_date" type="date" value="${gToday()}"></div></div>
    <div class="row"><div class="field" style="flex:1"><label>Kis shakal mein *</label><select id="gp_mode" onchange="$('gp_assetW').style.display=this.value==='Asset'?'block':'none'">
        ${GRAT_PAY_MODES.map(o=>`<option>${o}</option>`).join('')}</select></div>
      <div class="field" style="flex:1"><label>Amount / value (PKR) *</label><input id="gp_amt" type="number" step="1"></div></div>
    <div class="field" id="gp_assetW" style="display:none"><label>Asset ki tafseel</label><input id="gp_asset" placeholder="e.g. Mobile phone, bike, gold..."></div>
    <div class="field"><label>Notes</label><textarea id="gp_notes" rows="2"></textarea></div>
    <div class="row" style="justify-content:flex-end">
      <button class="btn ghost" onclick="closeModal()">Cancel</button>
      <button class="btn" id="gp_save" onclick="saveGratPay()">Save</button></div>`);
}
function gratPayBal(){
  const id=$('gp_emp').value; if(!id){$('gp_bal').textContent='';return;}
  const b=gratEnt.filter(r=>r.employee_id===id).reduce((s,r)=>s+Number(r.amount||0),0)-gratPay.filter(r=>r.employee_id===id).reduce((s,r)=>s+Number(r.amount||0),0);
  $('gp_bal').textContent='Balance: '+pkr(b); $('gp_amt').value=b>0?b:'';
}
async function saveGratPay(){
  const rec={employee_id:$('gp_emp').value, pay_date:$('gp_date').value, mode:$('gp_mode').value, amount:Number($('gp_amt').value||0),
    asset_desc:$('gp_mode').value==='Asset'?$('gp_asset').value.trim():null, notes:$('gp_notes').value.trim(), created_by:ME.id};
  if(!rec.employee_id||!rec.pay_date){alert('Employee aur date select karein');return;}
  if(!(rec.amount>0)){alert('Amount likhein');return;}
  const btn=$('gp_save'); btn.disabled=true; btn.textContent='Saving...';
  const r=await sb.from('gratuity_payouts').insert(rec);
  if(r.error){alert(r.error.message);btn.disabled=false;btn.textContent='Save';return;}
  logAct('Gratuity payout',gEmpName(rec.employee_id)+' '+pkr(rec.amount)+' ('+rec.mode+')');
  closeModal(); loadGratuity();
}

/* ---- per-employee statement (PDF) ---- */
function gratStatement(id){
  const e=gratEmp.find(x=>x.id===id); if(!e) return;
  const ents=gratEnt.filter(r=>r.employee_id===id).sort((a,b)=>String(a.month).localeCompare(String(b.month)));
  const pays=gratPay.filter(r=>r.employee_id===id).sort((a,b)=>String(a.pay_date).localeCompare(String(b.pay_date)));
  const tG=ents.reduce((s,r)=>s+Number(r.amount||0),0), tP=pays.reduce((s,r)=>s+Number(r.amount||0),0);
  const R=n=>'Rs '+(Number(n)||0).toLocaleString('en-US');
  const {jsPDF}=window.jspdf; const doc=new jsPDF();
  doc.setFontSize(15); doc.text('Gratuity Statement — '+e.name,14,16);
  doc.setFontSize(10); doc.text('CNIC: '+(e.cnic||'-')+'   |   Joining: '+(e.joining_date||'-')+'   |   Rate: '+GRAT_PCT+'% of monthly salary   |   Generated: '+gToday(),14,23);
  doc.autoTable({startY:28,head:[['Month','Salary','Gratuity ('+GRAT_PCT+'%)','Notes']],
    body:ents.map(r=>[gMonthLabel(r.month),R(r.salary),R(r.amount),r.notes||'']),foot:[['Total','',R(tG),'']],theme:'grid',styles:{fontSize:9}});
  if(pays.length) doc.autoTable({startY:doc.lastAutoTable.finalY+8,head:[['Payout date','Mode','Amount','Details']],
    body:pays.map(p=>[p.pay_date,p.mode||'',R(p.amount),[p.asset_desc,p.notes].filter(Boolean).join(' — ')]),theme:'grid',styles:{fontSize:9}});
  doc.setFontSize(12); doc.text('Balance: '+R(tG-tP),14,doc.lastAutoTable.finalY+10);
  doc.save('gratuity-'+e.name.replace(/\s+/g,'-').toLowerCase()+'.pdf');
  logAct('Gratuity statement',e.name);
}
function csvGratuity(){
  const rows=[...gratEnt.map(r=>({type:'gratuity',employee:gEmpName(r.employee_id),month_or_date:r.month,salary:r.salary,pct:r.pct,amount:r.amount,mode:'',details:r.notes||''})),
              ...gratPay.map(p=>({type:'payout',employee:gEmpName(p.employee_id),month_or_date:p.pay_date,salary:'',pct:'',amount:-Number(p.amount||0),mode:p.mode||'',details:[p.asset_desc,p.notes].filter(Boolean).join(' — ')}))];
  csvDl('gratuity',rows,['type','employee','month_or_date','salary','pct','amount','mode','details']);
}

/* ---- salary + gratuity INVOICE (PDF) — har entry ka ek page ---- */
function gratInvoice(ids){
  const list=ids.map(id=>gratEnt.find(x=>x.id===id)).filter(Boolean)
    .sort((a,b)=>gEmpName(a.employee_id).localeCompare(gEmpName(b.employee_id)));
  if(!list.length){alert('Entry nahi mili — page refresh karein.');return;}
  const R=n=>'Rs '+(Number(n)||0).toLocaleString('en-US');
  const {jsPDF}=window.jspdf; const doc=new jsPDF();
  list.forEach((x,i)=>{
    if(i) doc.addPage();
    const e=gratEmp.find(z=>z.id===x.employee_id)||{};
    // running gratuity balance up to and including this month
    const upto=gratEnt.filter(r=>r.employee_id===x.employee_id && String(r.month)<=String(x.month)).reduce((s,r)=>s+Number(r.amount||0),0);
    const paid=gratPay.filter(p=>p.employee_id===x.employee_id && String(p.pay_date).slice(0,7)<=String(x.month)).reduce((s,p)=>s+Number(p.amount||0),0);
    const invNo='GR-'+String(x.month).replace('-','')+'-'+String(x.id).slice(0,6).toUpperCase();
    doc.setFillColor(15,23,42); doc.rect(0,0,210,28,'F');
    doc.setTextColor(255,255,255); doc.setFontSize(18); doc.text('SALARY & GRATUITY INVOICE',14,13);
    doc.setFontSize(10); doc.text('Majid Ali  |  Prop Firm CRM',14,21);
    doc.text('Invoice #: '+invNo,196,13,{align:'right'}); doc.text('Date: '+gToday(),196,21,{align:'right'});
    doc.setTextColor(0,0,0);
    doc.autoTable({startY:36,theme:'plain',styles:{fontSize:11,cellPadding:2},columnStyles:{0:{fontStyle:'bold',cellWidth:45}},
      body:[['Employee',e.name||'-'],['CNIC',e.cnic||'-'],['Salary month',gMonthLabel(x.month)],['Joining date',e.joining_date||'-']]});
    doc.autoTable({startY:doc.lastAutoTable.finalY+6,theme:'grid',headStyles:{fillColor:[15,23,42]},styles:{fontSize:11,cellPadding:3},
      columnStyles:{1:{halign:'right'}},
      head:[['Description','Amount']],
      body:[['Gross salary ('+gMonthLabel(x.month)+')',R(x.salary)],
            Number(x.pct)>0?['Gratuity deduction ('+x.pct+'%)','- '+R(x.amount)]:['Gratuity deduction: OFF (not deducted this month)','- '+R(0)]],
      foot:[['Net salary paid',R(Number(x.salary||0)-Number(x.amount||0))]],footStyles:{fillColor:[22,163,74],textColor:255,fontStyle:'bold'}});
    doc.autoTable({startY:doc.lastAutoTable.finalY+8,theme:'grid',headStyles:{fillColor:[51,65,85]},styles:{fontSize:10,cellPadding:3},
      columnStyles:{1:{halign:'right'}},
      head:[['Gratuity account (up to this month)','Amount']],
      body:[['Total gratuity accumulated',R(upto)],['Gratuity paid out so far',R(paid)],['Your gratuity balance',R(upto-paid)]]});
    let y=doc.lastAutoTable.finalY+8;
    if(x.notes){ doc.setFontSize(9); doc.setTextColor(100); doc.text('Notes: '+String(x.notes).slice(0,150),14,y); y+=7; }
    // Terms & conditions (gratuity rules)
    doc.setFontSize(10); doc.setTextColor(0); doc.setFont(undefined,'bold'); doc.text('Gratuity Terms & Conditions',14,y); doc.setFont(undefined,'normal'); y+=5;
    doc.setFontSize(9); doc.setTextColor(60);
    GRAT_TERMS(GRAT_PCT).forEach((t,k)=>{ const lines=doc.splitTextToSize((k+1)+'. '+t,182); doc.text(lines,14,y); y+=lines.length*4.2+1.5; });
    doc.setTextColor(0); doc.setFontSize(10);
    doc.line(14,270,80,270); doc.text('Employer signature',14,275);
    doc.line(130,270,196,270); doc.text('Employee signature',130,275);
  });
  const one=list.length===1;
  const fname=one?('invoice-'+gEmpName(list[0].employee_id).replace(/\s+/g,'-').toLowerCase()+'-'+list[0].month+'.pdf')
                 :('invoices-'+list[0].month+'-'+list.length+'-employees.pdf');
  doc.save(fname);
  logAct('Gratuity invoice',one?gEmpName(list[0].employee_id)+' '+list[0].month:list.length+' invoices');
}
