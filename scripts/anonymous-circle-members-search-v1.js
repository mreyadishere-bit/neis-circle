/* Anonymous Circle member-directory search: deliberately scoped to its own DOM. */
(function(){
  'use strict';
  function escapeMarkup(value){
    return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  window.NEISAnonymousCircleMembersSearch=window.NEISAnonymousCircleMembersSearch||{};
  window.NEISAnonymousCircleMembersSearch.markup=(placeholder,label,emptyLabel,submitLabel)=>{
    const safe=escapeMarkup;
    return '<div class="anonymous-circle-member-search-wrap"><form class="anonymous-circle-member-search-form" data-anonymous-circle-member-search-form role="search"><svg class="anonymous-circle-member-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" fill="none" stroke="currentColor" stroke-width="1.8"></circle><path d="m16 16 4.3 4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path></svg><input type="search" class="anonymous-circle-member-search" data-anonymous-circle-member-search data-empty-label="'+safe(emptyLabel)+'" autocomplete="off" placeholder="'+safe(placeholder)+'" aria-label="'+safe(label)+'"><button type="submit" class="anonymous-circle-member-search-submit">'+safe(submitLabel)+'</button></form></div>';
  };
  if(window.__NEISAnonymousCircleMemberSearchBound)return;
  window.__NEISAnonymousCircleMemberSearchBound=true;

  function apply(form){
    const directory=form?.closest?.('[data-anonymous-circle-members-directory]');
    const list=directory?.querySelector?.('[data-anonymous-circle-member-search-results]');
    const input=form?.querySelector?.('[data-anonymous-circle-member-search]');
    if(!list||!input)return;
    const query=String(input.value||'').normalize('NFKC').trim().toLocaleLowerCase();
    const rows=Array.from(list.querySelectorAll(':scope > .anonymous-circle-member-row'));
    let visible=0;
    for(const row of rows){
      const id=String(row.querySelector('.anonymous-member-id')?.textContent||'').normalize('NFKC').trim().toLocaleLowerCase();
      const matches=!query||id.includes(query);
      row.hidden=!matches;
      if(matches)visible++;
    }
    let empty=list.querySelector(':scope > .anonymous-circle-member-search-empty');
    if(query&&rows.length&&!visible){
      if(!empty){
        empty=document.createElement('div');
        empty.className='empty anonymous-circle-member-search-empty';
        empty.textContent=input.dataset.emptyLabel||'No matching ID.';
        list.appendChild(empty);
      }
    }else if(empty)empty.remove();
  }

  document.addEventListener('input',event=>{
    const input=event.target?.closest?.('[data-anonymous-circle-member-search]');
    if(input)apply(input.closest('[data-anonymous-circle-member-search-form]'));
  });
  document.addEventListener('submit',event=>{
    const form=event.target?.closest?.('[data-anonymous-circle-member-search-form]');
    if(!form)return;
    event.preventDefault();
    apply(form);
  });
})();
