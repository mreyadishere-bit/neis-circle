/* NEIS Circle — complete Members & branches directory. */
(()=>{
 'use strict';
 if(window.__NEIS_ADMIN_MEMBERS_DIRECTORY_V1||typeof admin!=='function')return;
 window.__NEIS_ADMIN_MEMBERS_DIRECTORY_V1=true;
 const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
 const normalize=value=>clean(value).normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
 const filters={query:'',field:'all',school:'all',branch:'all',grade:'all',role:'all',profile:'all',details:'all',sort:'full_name',direction:'asc'};
 let completeLoadPromise=null,completeLoadAt=0,completeLoadUser='';
 const profileRows=()=>{
  const source=Array.isArray(state?.members)?state.members:[];
  const seen=new Set();
  return source.filter(row=>{
   const id=String(row?.id||'');
   if(!id||seen.has(id))return false;
   seen.add(id);return true;
  });
 };
 const schoolOf=row=>clean(row?.school_name||row?.schoolName)||'NEIS';
 const branchOf=row=>clean(row?.branch||row?.campus);
 const gradeOf=row=>clean(row?.grade);
 const roleOf=row=>clean(row?.role||'student').toLowerCase();
 const interestList=row=>{
  const raw=row?.interests;
  const values=Array.isArray(raw)?raw:String(raw??'').split(/[,;|]/);
  return values.map(clean).filter(Boolean);
 };
 const hasBio=row=>!!clean(row?.bio);
 const profileStatus=row=>{
  if(row?.onboarding_complete===true||String(row?.onboarding_complete).toLowerCase()==='true')return 'complete';
  if(row?.onboarding_complete===false||String(row?.onboarding_complete).toLowerCase()==='false')return 'incomplete';
  return 'unknown';
 };
 const isStudent=row=>roleOf(row)!=='admin'&&roleOf(row)!=='super_admin'&&roleOf(row)!=='owner';
 const initials=name=>clean(name).split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()||'ST';
 const uniqueValues=(rows,read)=>[...new Set(rows.map(read).map(clean).filter(Boolean))].sort(collator.compare);
 const options=(values,selected,allLabel)=>{
  return '<option value="all"'+(selected==='all'?' selected':'')+'>'+escape(allLabel)+'</option>'+
   values.map(value=>'<option value="'+escape(value)+'"'+(selected===value?' selected':'')+'>'+escape(value)+'</option>').join('');
 };
 const searchableValues=row=>({
  all:[row.full_name,row.username,row.id,schoolOf(row),branchOf(row),gradeOf(row),roleOf(row),interestList(row),row.bio],
  name:[row.full_name],username:[row.username],id:[row.id],
  school:[schoolOf(row)],branch:[branchOf(row)],grade:[gradeOf(row)],
  interests:[interestList(row)],bio:[row.bio]
 });
 const matches=(row)=>{
  if(filters.query){
   const value=normalize(searchableValues(row)[filters.field]||searchableValues(row).all);
   if(!value.includes(normalize(filters.query)))return false;
  }
  if(filters.school!=='all'&&schoolOf(row)!==filters.school)return false;
  if(filters.branch!=='all'&&branchOf(row)!==filters.branch)return false;
  if(filters.grade!=='all'&&gradeOf(row)!==filters.grade)return false;
  if(filters.role==='students'&&!isStudent(row))return false;
  if(filters.role==='admins'&&roleOf(row)!=='admin'&&roleOf(row)!=='super_admin'&&roleOf(row)!=='owner')return false;
  if(filters.role==='other'&&['student','admin','super_admin','owner'].includes(roleOf(row)))return false;
  if(filters.profile!=='all'&&profileStatus(row)!==filters.profile)return false;
  if(filters.details==='interests'&&!interestList(row).length)return false;
  if(filters.details==='no-interests'&&interestList(row).length)return false;
  if(filters.details==='bio'&&!hasBio(row))return false;
  if(filters.details==='no-bio'&&hasBio(row))return false;
  return true;
 };
 const sortedRows=()=>{
  const rows=profileRows().filter(matches);
  const key=filters.sort;
  rows.sort((a,b)=>{
   let av='',bv='';
   if(key==='school_name'){av=schoolOf(a);bv=schoolOf(b)}
   else if(key==='branch'){av=branchOf(a);bv=branchOf(b)}
   else if(key==='grade'){av=gradeOf(a);bv=gradeOf(b)}
   else if(key==='role'){av=roleOf(a);bv=roleOf(b)}
   else{av=clean(a.full_name||a.username);bv=clean(b.full_name||b.username)}
   const result=collator.compare(av,bv);
   return filters.direction==='desc'?-result:result;
  });
  return rows;
 };
 const formatRole=row=>{
  const role=roleOf(row);
  if(role==='admin')return {label:'Administrator',className:'admin'};
  if(role==='super_admin')return {label:'Super Admin',className:'super'};
  if(role==='owner')return {label:'Owner',className:'owner'};
  if(role==='student'||!role)return {label:'Student',className:'student'};
  return {label:role.replace(/[_-]+/g,' ').replace(/\b\w/g,s=>s.toUpperCase()),className:'other'};
 };
 const renderRow=row=>{
  const name=clean(row.full_name)||'Unnamed student';
  const username=clean(row.username);
  const id=String(row.id||'');
  const branch=branchOf(row);
  const grade=gradeOf(row);
  const interests=interestList(row);
  const role=formatRole(row);
  const status=profileStatus(row);
  const statusLabel=status==='complete'?'Complete':status==='incomplete'?'Incomplete':'Not recorded';
  const interestLabel=interests.length?interests.slice(0,2).join(' · '):'No interests added';
  const extra=interests.length>2?' +'+(interests.length-2):'';
  return '<tr>'+
   '<td class="amd-member-cell"><span class="amd-avatar" aria-hidden="true">'+escape(initials(name))+'</span><span class="amd-member-copy"><strong>'+escape(name)+'</strong><small>@'+escape(username||'username not set')+' <i>·</i> '+escape(id.slice(0,8))+'</small></span></td>'+
   '<td><span class="amd-school">'+escape(schoolOf(row))+'</span></td>'+
   '<td>'+(branch?'<span class="amd-branch">'+escape(branch)+'</span>':'<span class="amd-muted">Not set</span>')+'</td>'+
   '<td>'+(grade?'<span class="amd-grade">'+escape(grade)+'</span>':'<span class="amd-muted">Not set</span>')+'</td>'+
   '<td><span class="amd-role '+role.className+'">'+escape(role.label)+'</span></td>'+
   '<td><span class="amd-profile '+status+'"><i></i>'+statusLabel+'</span></td>'+
   '<td><span class="amd-interests" title="'+escape(interests.join(', ')||'No interests added')+'">'+escape(interestLabel)+escape(extra)+'</span></td>'+
   '</tr>';
 };
 const directoryMarkup=()=>{
  const rows=profileRows();
  const schools=uniqueValues(rows,schoolOf);
  const branches=uniqueValues(rows.filter(row=>filters.school==='all'||schoolOf(row)===filters.school),branchOf);
  const grades=uniqueValues(rows,gradeOf);
  const students=rows.filter(isStudent).length;
  const admins=rows.length-students;
  const incomplete=rows.filter(row=>profileStatus(row)==='incomplete').length;
  const institutions=schools.length;
  return '<section class="module-card amd-directory" data-admin-members-branches aria-label="Members and branches directory">'+
   '<header class="amd-header"><div><span class="amd-eyebrow">PEOPLE DIRECTORY</span><h2>Members &amp; branches</h2><p>Browse every member profile, compare school details and narrow the directory with precise filters.</p></div>'+
   '<div class="amd-header-total"><span>PROFILES</span><strong data-member-total>'+rows.length.toLocaleString()+'</strong></div></header>'+
   '<div class="amd-stats">'+
    '<div class="amd-stat"><span class="amd-stat-icon all">◎</span><div><small>All profiles</small><strong>'+rows.length.toLocaleString()+'</strong></div></div>'+
    '<div class="amd-stat"><span class="amd-stat-icon students">♙</span><div><small>Students</small><strong>'+students.toLocaleString()+'</strong></div></div>'+
    '<div class="amd-stat"><span class="amd-stat-icon admins">◇</span><div><small>Administrators</small><strong>'+admins.toLocaleString()+'</strong></div></div>'+
    '<div class="amd-stat"><span class="amd-stat-icon incomplete">◷</span><div><small>Incomplete profiles</small><strong>'+incomplete.toLocaleString()+'</strong></div></div>'+
    '<div class="amd-stat"><span class="amd-stat-icon schools">⌂</span><div><small>Institutions</small><strong>'+institutions.toLocaleString()+'</strong></div></div>'+
   '</div>'+
   '<div class="amd-controls"><div class="amd-search-row">'+
    '<label class="amd-search"><span aria-hidden="true">⌕</span><select data-member-search-field aria-label="Search in"><option value="all"'+(filters.field==='all'?' selected':'')+'>Everything</option><option value="name"'+(filters.field==='name'?' selected':'')+'>Name</option><option value="username"'+(filters.field==='username'?' selected':'')+'>Username</option><option value="id"'+(filters.field==='id'?' selected':'')+'>Student ID</option><option value="school"'+(filters.field==='school'?' selected':'')+'>Institution</option><option value="branch"'+(filters.field==='branch'?' selected':'')+'>Branch</option><option value="grade"'+(filters.field==='grade'?' selected':'')+'>Grade / year</option><option value="interests"'+(filters.field==='interests'?' selected':'')+'>Interests</option><option value="bio"'+(filters.field==='bio'?' selected':'')+'>Bio</option></select><input type="search" data-member-search autocomplete="off" placeholder="Search names, usernames, IDs, interests…" value="'+escape(filters.query)+'" aria-label="Search member directory"></label>'+
    '<button type="button" class="amd-reset" data-member-clear>Reset filters</button>'+
    '<button type="button" class="amd-refresh" data-member-reload>Refresh list ↻</button>'+
    '<button type="button" class="amd-export" data-member-export>Export CSV ↓</button>'+
   '</div><div class="amd-filter-grid">'+
    '<label><span>Institution</span><select data-member-filter="school">'+options(schools,filters.school,'All institutions')+'</select></label>'+
    '<label><span>Branch / campus</span><select data-member-filter="branch">'+options(branches,filters.branch,'All branches')+'</select></label>'+
    '<label><span>Grade / year</span><select data-member-filter="grade">'+options(grades,filters.grade,'All grades')+'</select></label>'+
    '<label><span>Account type</span><select data-member-filter="role"><option value="all"'+(filters.role==='all'?' selected':'')+'>All accounts</option><option value="students"'+(filters.role==='students'?' selected':'')+'>Students</option><option value="admins"'+(filters.role==='admins'?' selected':'')+'>Administrators</option><option value="other"'+(filters.role==='other'?' selected':'')+'>Other roles</option></select></label>'+
    '<label><span>Profile status</span><select data-member-filter="profile"><option value="all"'+(filters.profile==='all'?' selected':'')+'>All statuses</option><option value="complete"'+(filters.profile==='complete'?' selected':'')+'>Complete</option><option value="incomplete"'+(filters.profile==='incomplete'?' selected':'')+'>Incomplete</option><option value="unknown"'+(filters.profile==='unknown'?' selected':'')+'>Not recorded</option></select></label>'+
    '<label><span>Profile details</span><select data-member-filter="details"><option value="all"'+(filters.details==='all'?' selected':'')+'>Any details</option><option value="interests"'+(filters.details==='interests'?' selected':'')+'>Has interests</option><option value="no-interests"'+(filters.details==='no-interests'?' selected':'')+'>No interests</option><option value="bio"'+(filters.details==='bio'?' selected':'')+'>Has bio</option><option value="no-bio"'+(filters.details==='no-bio'?' selected':'')+'>No bio</option></select></label>'+
   '</div></div>'+
   '<div class="amd-table-scroll" role="region" aria-label="Scrollable member directory" tabindex="0"><table class="amd-table"><thead><tr>'+
    '<th class="amd-col-member"><button type="button" data-member-sort="full_name">MEMBER <span data-member-sort-icon="full_name">↕</span></button></th>'+
    '<th><button type="button" data-member-sort="school_name">INSTITUTION <span data-member-sort-icon="school_name">↕</span></button></th>'+
    '<th><button type="button" data-member-sort="branch">BRANCH / CAMPUS <span data-member-sort-icon="branch">↕</span></button></th>'+
    '<th><button type="button" data-member-sort="grade">GRADE / YEAR <span data-member-sort-icon="grade">↕</span></button></th>'+
    '<th><button type="button" data-member-sort="role">ACCESS <span data-member-sort-icon="role">↕</span></button></th>'+
    '<th>PROFILE</th><th>INTERESTS</th>'+
   '</tr></thead><tbody data-member-rows></tbody></table></div>'+
   '<footer class="amd-footer"><span data-member-count>Loading member profiles…</span><span class="amd-footer-note">Directory data is limited to profile information available to the admin workspace.</span></footer>'+
  '</section>';
 };
 function drawRows(){
  const root=document.querySelector('[data-admin-members-branches]');
  if(!root)return;
  const all=profileRows(),rows=sortedRows(),body=root.querySelector('[data-member-rows]');
  if(!body)return;
  body.innerHTML=rows.length?rows.map(renderRow).join(''):'<tr><td colspan="7"><div class="amd-empty"><strong>No members match these filters</strong><span>Try clearing one or more filters.</span></div></td></tr>';
  const count=root.querySelector('[data-member-count]');
  if(count)count.textContent='Showing '+rows.length.toLocaleString()+' of '+all.length.toLocaleString()+' profiles';
  root.querySelectorAll('[data-member-sort-icon]').forEach(icon=>{
   const key=icon.dataset.memberSortIcon;
   icon.textContent=filters.sort===key?(filters.direction==='asc'?'↑':'↓'):'↕';
   const button=icon.closest('button');
   if(button)button.setAttribute('aria-label','Sort by '+key.replace('_',' ')+(filters.sort===key?' '+filters.direction:''));
  });
 }
 function refreshBranchOptions(root){
  const select=root.querySelector('[data-member-filter="branch"]');
  if(!select)return;
  const values=uniqueValues(profileRows().filter(row=>filters.school==='all'||schoolOf(row)===filters.school),branchOf);
  if(filters.branch!=='all'&&!values.includes(filters.branch))filters.branch='all';
  select.innerHTML=options(values,filters.branch,'All branches');
 }
 async function loadCompleteDirectory(force=false){
  const root=document.querySelector('[data-admin-members-branches]');
  const userId=authUser?.id;
  if(!root||!state?.isAdmin||!userId||!sb)return;
  if(completeLoadPromise)return completeLoadPromise;
  if(!force&&completeLoadUser===userId&&completeLoadAt&&Date.now()-completeLoadAt<60000)return;
  const count=root.querySelector('[data-member-count]');
  if(count)count.textContent='Loading the complete member directory…';
  completeLoadPromise=(async()=>{
   try{
    const all=[],pageSize=1000,columns='id,full_name,username,avatar_url,grade,branch,campus,school_name,bio,interests,role,onboarding_complete';
    let offset=0;
    while(true){
     const response=await sb.from('profiles').select(columns).order('full_name',{ascending:true}).order('id',{ascending:true}).range(offset,offset+pageSize-1);
     if(response.error)throw response.error;
     const page=Array.isArray(response.data)?response.data:[];
     all.push(...page);
     if(page.length<pageSize)break;
     offset+=pageSize;
    }
    if(authUser?.id!==userId||state?.isAdmin!==true||state?.view!=='admin')return;
    const unique=new Map();
    for(const profile of all)if(profile?.id)unique.set(String(profile.id),profile);
    state.members=[...unique.values()];
    completeLoadUser=userId;completeLoadAt=Date.now();
    const schoolSelect=root.querySelector('[data-member-filter="school"]');
    const gradeSelect=root.querySelector('[data-member-filter="grade"]');
    if(schoolSelect){
     if(filters.school!=='all'&&!uniqueValues(state.members,schoolOf).includes(filters.school))filters.school='all';
     schoolSelect.innerHTML=options(uniqueValues(state.members,schoolOf),filters.school,'All institutions');
    }
    if(gradeSelect){
     if(filters.grade!=='all'&&!uniqueValues(state.members,gradeOf).includes(filters.grade))filters.grade='all';
     gradeSelect.innerHTML=options(uniqueValues(state.members,gradeOf),filters.grade,'All grades');
    }
    refreshBranchOptions(root);
    drawRows();
   }catch(error){
    console.warn('[NEIS admin member directory] Full profile refresh failed:',String(error?.message||error).slice(0,160));
    if(count&&root.isConnected)count.textContent='Could not refresh the full directory. Existing loaded profiles remain visible.';
   }
  })().finally(()=>{completeLoadPromise=null});
  return completeLoadPromise;
 }
 function resetFilters(root){
  Object.assign(filters,{query:'',field:'all',school:'all',branch:'all',grade:'all',role:'all',profile:'all',details:'all',sort:'full_name',direction:'asc'});
  root.querySelector('[data-member-search]').value='';
  root.querySelector('[data-member-search-field]').value='all';
  root.querySelectorAll('[data-member-filter]').forEach(select=>{select.value=filters[select.dataset.memberFilter]});
  refreshBranchOptions(root);drawRows();
 }
 function csvCell(value){
  const safe=String(value??'').replace(/^[\s]*[=+\-@]/,match=>"'"+match);
  return '"'+safe.replace(/"/g,'""')+'"';
 }
 function exportRows(){
  const rows=sortedRows();
  const headings=['Profile ID','Full name','Username','Institution','Branch / campus','Grade / year','Role','Profile status','Interests','Bio'];
  const lines=[headings,...rows.map(row=>[
   row.id,row.full_name,row.username,schoolOf(row),branchOf(row),gradeOf(row),formatRole(row).label,
   profileStatus(row),interestList(row).join('; '),row.bio
  ])].map(line=>line.map(csvCell).join(',')).join('\r\n');
  const blob=new Blob(['\ufeff'+lines],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),anchor=document.createElement('a');
  anchor.href=url;anchor.download='neis-circle-members.csv';document.body.appendChild(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1200);
 }
 const baseAdmin=admin;
 admin=function(){
  const html=baseAdmin.apply(this,arguments);
  if(!state?.isAdmin)return html;
  const legacy=/<section class="module-card [^"]*" data-admin-members-branches[\s\S]*?<\/section>/;
  if(!legacy.test(html))return html;
  return html.replace(legacy,directoryMarkup());
 };
 document.addEventListener('input',event=>{
  const target=event.target;
  if(target?.matches?.('[data-member-search]')){
   filters.query=target.value;drawRows();
  }
 });
 document.addEventListener('change',event=>{
  const target=event.target;
  if(target?.matches?.('[data-member-search-field]')){filters.field=target.value;drawRows();return}
  if(target?.matches?.('[data-member-filter]')){
   const key=target.dataset.memberFilter;
   filters[key]=target.value;
   if(key==='school')refreshBranchOptions(document.querySelector('[data-admin-members-branches]'));
   drawRows();
  }
 });
 document.addEventListener('click',event=>{
  const root=event.target?.closest?.('[data-admin-members-branches]');
  if(!root)return;
  const clear=event.target.closest('[data-member-clear]');
  if(clear){resetFilters(root);return}
  const exportButton=event.target.closest('[data-member-export]');
  if(exportButton){exportRows();return}
  const reload=event.target.closest('[data-member-reload]');
  if(reload){void loadCompleteDirectory(true);return}
  const sort=event.target.closest('[data-member-sort]');
  if(sort){
   const key=sort.dataset.memberSort;
   if(filters.sort===key)filters.direction=filters.direction==='asc'?'desc':'asc';
   else{filters.sort=key;filters.direction='asc'}
   drawRows();
  }
 });
 document.addEventListener('DOMContentLoaded',()=>drawRows(),{once:true});
 window.addEventListener('neis:members-directory-updated',drawRows);
 const baseRender=render;
 if(typeof baseRender==='function'){
  render=function(){
   const result=baseRender.apply(this,arguments);
   if(state?.view==='admin')requestAnimationFrame(()=>{drawRows();void loadCompleteDirectory()});
   return result;
  };
 }
})();