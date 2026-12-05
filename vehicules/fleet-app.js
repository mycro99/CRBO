import {CATEGORIES,EVENT_KINDS,TYRES,FIELD_LABELS,todayISO,displayDate,plateKey,deadline,vehicleSituation,overlaps} from './fleet-core.js?v=2';
import {notifyVehicleChange,setupVehicleNotifications} from './fleet-notifications.js?v=1';
import {escapeHTML as e,friendlyError,downloadFile,csvText} from '../inventaire/inventory-ui.js';
const $=id=>document.getElementById(id),number=new Intl.NumberFormat('fr-BE');
const refreshPush=setupVehicleNotifications($('fleet-push'),$('fleet-push-status'));
let store,user=null,state={vehicles:[],events:[],ready:false,online:false},stop=()=>{},stopHistory=()=>{},detailId='',history=[],historyReady=false,saving=false,dirty=false,handler=null,operationId='',toastTimer;
const current=id=>state.vehicles.find(v=>v.id===id),writable=()=>Boolean(user&&state.ready&&state.online&&navigator.onLine&&!saving);
const fold=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const act=(action,id,label,write=false,extra='')=>`<button type="button" class="button small" data-action="${action}" data-vehicle="${e(id)}" ${extra} ${write&&!writable()?'disabled':''}>${e(label)}</button>`;
function notify(text){clearTimeout(toastTimer);$('fleet-toast').textContent=text;$('fleet-toast').hidden=false;toastTimer=setTimeout(()=>$('fleet-toast').hidden=true,6000);}
function showError(error){$('fleet-error').textContent=error.code==='permission-denied'?'Firebase refuse l’accès au suivi des véhicules. Les règles des collections vehicles et vehicleEvents doivent être vérifiées. Aucune donnée existante n’a été modifiée.':friendlyError(error);$('fleet-error').hidden=false;}
function updateStatus(){
 $('fleet-status').textContent=saving?'Enregistrement en cours — gardez cette page ouverte':!user?'Connexion staff nécessaire':!state.ready?'Chargement des véhicules…':!state.online||!navigator.onLine?'Hors connexion — consultation uniquement':'Synchronisé avec le parc du CS';
 $('fleet-status').className=writable()?'saved':'pending';$('fleet-add').disabled=!writable();$('fleet-export').disabled=!user||!state.ready;
 $('fleet-submit').disabled=!writable();document.querySelectorAll('[data-fleet-close]').forEach(b=>b.disabled=saving);
}
function deadlineBadge(date){const due=deadline(date);return `<span class="status ${due.key}">${e(due.label)}</span>${date&&due.key!=='ok'?`<small>${e(displayDate(date))}</small>`:''}`;}
const statusMarks={available:'✓',primary:'✓',loan:'↗',garage:'×',unavailable:'×',maintenance:'×',archived:'–'};
function plateBadge(v,s){
 const key=v.active===false?'archived':s.key;
 const label=v.active===false?'Archivé':s.label;
 return `<button type="button" class="fleet-plate ${e(key)}" data-action="detail" data-vehicle="${e(v.id)}"><span class="fleet-plate-mark" aria-hidden="true">${e(statusMarks[key]||'–')}</span><span class="fleet-plate-text">${e(v.plate)}<span class="fleet-plate-label">${e(label)}</span></span></button>`;
}
function situationBadge(s){return `<span class="fleet-state ${e(s.key)}">${e(s.label)}</span>${s.assignment&&s.current.length?'<small>Véhicule principal</small>':''}${s.late?'<small class="fleet-late">Fin prévue dépassée — suivi à clôturer</small>':''}${s.current.length>1?`<small>${s.current.length} suivis simultanés</small>`:''}`;}
function render(){
 updateStatus();if(!state.ready)return;
 const active=state.vehicles.filter(v=>v.active!==false),situation=v=>vehicleSituation(v,state.events),due=v=>[v.inspectionDate,v.fuelDate].some(d=>['expired','soon'].includes(deadline(d).key));
 $('fleet-total').textContent=active.length;$('fleet-unavailable').textContent=active.filter(v=>situation(v).current.length).length;$('fleet-due').textContent=active.filter(due).length;$('fleet-planned').textContent=active.filter(v=>situation(v).upcoming.length).length;
 const query=fold($('fleet-search').value),category=$('fleet-category').value,filter=$('fleet-filter').value;
 const rows=state.vehicles.filter(v=>{
  if(filter==='archived'?v.active!==false:v.active===false)return false;
  const s=situation(v);if(category&&v.category!==category)return false;
  if(query&&!fold([v.plate,v.usage,v.model,v.location,s.location,v.notes].join(' ')).includes(query))return false;
  return filter==='available'?!s.current.length:filter==='unavailable'?s.current.length:filter==='due'?due(v):filter==='planned'?s.upcoming.length:true;
 }).sort((a,b)=>String(a.category||'').localeCompare(String(b.category||''))||String(a.plate||a.id).localeCompare(String(b.plate||b.id)));
 $('fleet-count').textContent=`${rows.length} véhicule(s) affiché(s)`;
 $('fleet-body').innerHTML=rows.length?rows.map(v=>{
  const s=situation(v),next=s.upcoming[0],ongoing=s.current[0]||s.assignment;
  return `<tr><th scope="row">${plateBadge(v,s)}<small>${e(v.usage||CATEGORIES[v.category]||v.category)}</small><small>${e(v.model||'Modèle à renseigner')}${v.active===false?' · Archivé':''}</small></th><td data-label="Situation / lieu">${situationBadge(s)}<small>${e(s.location)}</small>${ongoing?`<small>${e(ongoing.reason)}</small><small>Du ${e(displayDate(ongoing.startDate))} au ${e(ongoing.endDate?displayDate(ongoing.endDate):'fin à confirmer')}</small>`:''}${next?`<small class="fleet-next">Prévu le ${e(displayDate(next.startDate))} : ${e(EVENT_KINDS[next.kind])}</small>`:''}</td><td data-label="Kilométrage">${v.km===null||v.km===undefined?'—':number.format(v.km)+' km'}</td><td data-label="Contrôle technique">${deadlineBadge(v.inspectionDate)}</td><td data-label="Carte carburant">${deadlineBadge(v.fuelDate)}</td><td data-label="Pneus / équipements"><strong>${e(TYRES[v.tyres]||'À préciser')}</strong>${v.tyresDate?`<small>Changement : ${e(displayDate(v.tyresDate))}</small>`:''}<small>Tablette : ${e(v.tablet||'—')}</small><small>Radio / ISSI : ${e(v.radio||'—')}</small></td><td><div class="fleet-actions">${act('detail',v.id,'Fiche / historique')}${v.active!==false?act('event',v.id,'Prêt / indisponibilité',true):''}${act('archive',v.id,v.active===false?'Remettre dans le parc':'Retirer du parc',true)}${v.active===false?act('delete-archived',v.id,'Supprimer définitivement',true):''}</div></td></tr>`;
 }).join(''):'<tr><td colspan="7" class="empty">Aucun véhicule dans cette sélection. Utilisez « Ajouter un véhicule » pour créer une fiche.</td></tr>';
 if(detailId&&$('fleet-detail').open)renderDetail();
}
const input=(name,label,value='',type='text',attributes='')=>`<label>${e(label)}<input name="${name}" type="${type}" value="${e(value??'')}" ${attributes}></label>`;
const select=(name,label,values,value)=>`<label>${e(label)}<select name="${name}">${Object.entries(values).map(([key,label])=>`<option value="${key}" ${key===value?'selected':''}>${e(label)}</option>`).join('')}</select></label>`;
function editor(title,body,onSubmit,label='Enregistrer'){
 if(saving)return;handler=onSubmit;operationId=crypto.randomUUID();dirty=false;$('fleet-editor-title').textContent=title;$('fleet-editor-body').innerHTML=body;$('fleet-form-error').textContent='';$('fleet-submit').textContent=label;$('fleet-submit').hidden=!onSubmit;if(!$('fleet-editor').open)$('fleet-editor').showModal();updateStatus();
}
function closeEditor(){if(saving)return;if(dirty&&!confirm('Fermer sans enregistrer les modifications ?'))return;$('fleet-editor').close();handler=null;dirty=false;}
for(const b of document.querySelectorAll('[data-fleet-close]'))b.addEventListener('click',closeEditor);
$('fleet-editor').addEventListener('cancel',event=>{event.preventDefault();closeEditor();});
$('fleet-form').addEventListener('input',()=>{dirty=true;});
$('fleet-form').addEventListener('submit',async event=>{
 event.preventDefault();if(!handler||saving)return;if(!writable()){$('fleet-form-error').textContent='Attendez la connexion et la synchronisation avant de valider.';return;}
 const submit=handler,author=user,submittedId=operationId,data=new FormData($('fleet-form')),controls=[...$('fleet-editor-body').querySelectorAll('input,select,textarea,button')].map(el=>[el,el.disabled]);saving=true;updateStatus();controls.forEach(([el])=>el.disabled=true);
 try {
  const result=await submit(data,submittedId);
  dirty=false;handler=null;$('fleet-editor').close();notify('Enregistrement confirmé.');
  if(result?.notifyStaff && author===user){
   notifyVehicleChange(author,submittedId).catch(()=>{
    if(author===user)notify('Enregistrement confirmé. L’envoi des notifications n’a pas pu être confirmé.');
   });
  }
 }
 catch(error){$('fleet-form-error').textContent=friendlyError(error);}
 finally{controls.forEach(([el,disabled])=>el.disabled=disabled);saving=false;render();}
});
function editVehicle(v){
 const source=v||{plate:'',category:'amu',tyres:'unknown'};
 editor(v?'Modifier — '+v.plate:'Ajouter un véhicule',`<div class="form-grid">${input('plate','Plaque',source.plate,'text',`required maxlength="24" autocomplete="off" ${v?'readonly':''}`)}${select('category','Catégorie',CATEGORIES,source.category)}${input('usage','Utilisation / affectation',source.usage,'text','maxlength="100" placeholder="Ex. véhicule de réserve"')}${input('location','Localisation habituelle',source.location,'text','maxlength="160" placeholder="Centre de secours, garage…"')}${input('model','Marque / modèle',source.model,'text','maxlength="120"')}${input('km','Kilométrage',source.km,'number','min="0" max="9999999" step="1" inputmode="numeric"')}${input('inspectionDate','Prochain contrôle technique',source.inspectionDate,'date')}${input('fuelDate','Carte carburant : date de validité',source.fuelDate,'date')}${select('tyres','Pneus montés',TYRES,source.tyres)}${input('tyresDate','Dernier changement de pneus',source.tyresDate,'date')}${input('tablet','Identifiant de la tablette',source.tablet,'text','maxlength="100"')}${input('radio','ISSI / identifiant radio',source.radio,'text','maxlength="100"')}<label class="full">Remarques<textarea name="notes" rows="3" maxlength="2000">${e(source.notes||'')}</textarea></label>${v?'<label class="checkbox-label full"><input type="checkbox" name="allowKmCorrection">Autoriser une correction à la baisse du kilométrage</label><p class="muted full">La plaque identifie cette fiche. Pour une autre plaque, créez une nouvelle fiche ; l’ancienne peut être archivée sans perdre son historique.</p>':''}</div>`,async(fd,id)=>{
  const data=Object.fromEntries(fd);return store.saveVehicle(data,{id:v?.id||plateKey(data.plate),create:!v,expectedRevision:v?.revision||0,allowKmCorrection:fd.has('allowKmCorrection')},id);
 });
}
function editEvent(v,event=null){
 const value=event||{kind:'loan',startDate:todayISO(),endDate:'',reason:'',location:'',notes:''};
 editor((event?'Modifier le suivi — ':'Prêt / indisponibilité — ')+v.plate,`<div class="form-grid">${select('kind','Type de suivi',EVENT_KINDS,value.kind)}${input('location','Bénéficiaire / garage / lieu',value.location,'text','maxlength="160"')}${input('startDate','Du',value.startDate,'date','required')}${input('endDate','Au (prévu, facultatif)',value.endDate,'date')}<label class="full">Motif<input name="reason" value="${e(value.reason)}" maxlength="300" required></label><label class="full">Remarques / horaires (matinée, etc.)<textarea name="notes" rows="3" maxlength="2000">${e(value.notes||'')}</textarea></label></div><p class="notice">Une date de fin prévue ne clôture pas le suivi. Confirmez manuellement la fin du suivi. « Véhicule principal » est une affectation : elle ne rend pas le véhicule indisponible.</p><p id="fleet-overlap" class="notice warning" hidden></p>`,async(fd,id)=>store.saveEvent(v.id,{type:event?'edit':'create',id:event?.id,event:Object.fromEntries(fd),expectedVehicleRevision:v.revision,expectedEventRevision:event?.revision},id));
 const warn=()=>{const data=Object.fromEntries(new FormData($('fleet-form')));const clashes=state.events.filter(item=>item.vehicleId===v.id&&item.id!==event?.id&&item.open&&data.startDate&&((item.kind==='primary')===(data.kind==='primary'))&&overlaps(data,item));$('fleet-overlap').hidden=!clashes.length;$('fleet-overlap').textContent=clashes.length?'Attention : un autre suivi ouvert couvre cette période. Vérifiez les dates avant d’enregistrer.':'';};
 for(const name of ['startDate','endDate','kind'])$('fleet-form').elements[name].addEventListener('change',warn);warn();
}
function finishEvent(v,event,cancel=false){
 editor((cancel?'Annuler le suivi — ':'Confirmer le retour / la fin — ')+v.plate,`<p>${e(EVENT_KINDS[event.kind])} · ${e(event.reason)} · depuis le ${e(displayDate(event.startDate))}</p>${cancel?'<label>Motif d’annulation<textarea name="cancelReason" required maxlength="300" rows="3"></textarea></label>':`<div class="form-grid">${input('returnDate','Date réelle de retour / fin',todayISO(),'date',`required min="${e(event.startDate)}" max="${todayISO()}"`)}<label class="full">Remarque de clôture<textarea name="returnNotes" maxlength="1000" rows="3"></textarea></label></div>`}<p class="muted">La trace du suivi sera conservée dans l’historique.</p>`,async(fd,id)=>store.saveEvent(v.id,{type:cancel?'cancel':'return',id:event.id,...Object.fromEntries(fd),expectedVehicleRevision:v.revision,expectedEventRevision:event.revision},id),cancel?'Confirmer l’annulation':'Confirmer le retour / la fin');
}
function archive(v){
 const restore=v.active===false;
 const action=restore?'Remettre dans le parc':'Retirer du parc';
 const message=restore?'Le véhicule réapparaîtra dans la liste active.':'Le véhicule disparaîtra de la liste active. Sa fiche et son historique resteront accessibles sous « Véhicules archivés ».';
 if(!restore&&v.openEventCount>0){
  editor(action+' — '+v.plate,'<p>Clôture ou annule les suivis encore ouverts dans « Fiche / historique » avant de retirer ce véhicule.</p>',null);
  return;
 }
 editor(action+' — '+v.plate,`<p>${message}</p>`,(_,id)=>store.setActive(v.id,restore,v.revision,id),action);
}
function deleteArchived(v){
 if(v.active!==false)return;
 const action='Supprimer définitivement';
 editor(action+' — '+v.plate,`<p class="notice error">La fiche et tout son historique seront effacés. Cette action est irréversible.</p>${input('confirmPlate','Retapez la plaque '+v.plate+' pour confirmer','','text','required maxlength="24" autocomplete="off"')}`,async fd=>{
  if(String(fd.get('confirmPlate')).trim().toUpperCase()!==v.plate)throw new Error('La plaque saisie ne correspond pas.');
  try{await store.deleteArchivedVehicle(v.id,v.revision,v.createdAt);}
  catch(error){
   if(error.code==='permission-denied')throw new Error('Firebase refuse la suppression. Vérifiez les droits de suppression de la fiche et de son historique. Aucune donnée supprimée.');
   throw error;
  }
  if(detailId===v.id)closeDetail();
 },action);
}
function auditValue(field,value){if(value===null||value===undefined||value==='')return '—';if(field==='category')return CATEGORIES[value]||value;if(field==='tyres')return TYRES[value]||value;if(['inspectionDate','fuelDate','tyresDate'].includes(field))return displayDate(value);if(field==='km')return number.format(value)+' km';return String(value);}
function stamp(value){return value?.toDate?value.toDate().toLocaleString('fr-BE',{timeZone:'Europe/Brussels'}):'';}
function showDetail(id){
 if(!user||!state.ready)return;stopHistory();detailId=id;history=[];historyReady=false;$('fleet-history-status').textContent='Chargement de l’historique…';$('fleet-detail').showModal();renderDetail();
 const requested=id;stopHistory=store.watchHistory(id,(entries,metadata)=>{if(detailId!==requested||!user)return;history=entries;historyReady=entries.length>0||!metadata?.fromCache;$('fleet-history-status').textContent=metadata?.fromCache?'Historique en cache — en attente de synchronisation serveur.':'';renderDetail();},error=>{if(detailId===requested)$('fleet-history-status').textContent=friendlyError(error);});
}
function closeDetail(){stopHistory();stopHistory=()=>{};detailId='';history=[];historyReady=false;$('fleet-detail').close();$('fleet-detail-body').replaceChildren();$('fleet-history').replaceChildren();$('fleet-detail-title').textContent='Fiche véhicule';$('fleet-history-status').textContent='';}
$('fleet-detail-close').addEventListener('click',closeDetail);$('fleet-detail').addEventListener('cancel',event=>{event.preventDefault();closeDetail();});
function renderDetail(){
 const v=current(detailId);if(!v)return;const situation=vehicleSituation(v,state.events);$('fleet-detail-title').textContent=v.plate+' — '+(v.usage||CATEGORIES[v.category]);
 $('fleet-detail-body').innerHTML=`<div class="fleet-detail-summary">${situationBadge(situation)}<p>${e(situation.location)}</p>${v.notes?`<p class="detail-notes">${e(v.notes)}</p>`:''}</div><dl class="fleet-specs">${[['Modèle',v.model],['Kilométrage',v.km===null||v.km===undefined?'—':number.format(v.km)+' km'],['Contrôle technique',displayDate(v.inspectionDate)],['Carte carburant',displayDate(v.fuelDate)],['Pneus',TYRES[v.tyres]],['Dernier changement',displayDate(v.tyresDate)],['Tablette',v.tablet],['Radio / ISSI',v.radio]].map(([label,value])=>`<div><dt>${e(label)}</dt><dd>${e(value||'—')}</dd></div>`).join('')}</dl><div class="action-row">${act('edit',v.id,'Modifier la fiche',true)}${v.active!==false?act('event',v.id,'Ajouter un prêt / suivi',true):''}${act('archive',v.id,v.active===false?'Remettre dans le parc':'Retirer du parc',true)}${v.active===false?act('delete-archived',v.id,'Supprimer définitivement',true):''}</div>`;
 const episodes=history.filter(item=>item.kind!=='record').sort((a,b)=>String(b.startDate||'').localeCompare(String(a.startDate||''))),audit=history.filter(item=>item.kind==='record').sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
 $('fleet-history').innerHTML=`<h3>Prêts et indisponibilités</h3>${!historyReady?'<p class="muted">Chargement…</p>':!episodes.length?'<p class="muted">Aucun suivi enregistré.</p>':episodes.map(item=>`<article class="fleet-episode ${item.open?'open':''}"><div class="request-heading"><h4>${e(EVENT_KINDS[item.kind]||item.kind)}</h4><span class="status ${item.cancelled?'unknown':item.open?'soon':'ok'}">${item.cancelled?'Annulé':item.open?item.startDate>todayISO()?'Prévu':'Ouvert':'Terminé'}</span></div><p><strong>${e(displayDate(item.startDate))}</strong> → ${e(item.endDate?displayDate(item.endDate):'Fin prévue inconnue')}${item.returnDate?`<br>Retour / fin réel(le) : <strong>${e(displayDate(item.returnDate))}</strong>`:''}</p><p>${e(item.reason)}</p>${item.location?`<p class="muted">${e(item.location)}</p>`:''}${item.notes?`<p class="detail-notes">${e(item.notes)}</p>`:''}${item.returnNotes?`<p class="detail-notes">Clôture : ${e(item.returnNotes)}</p>`:''}${item.cancelled?`<p>Annulation : ${e(item.cancelReason||'')}</p>`:''}<small class="muted">${e(item.createdBy||'')} · ${e(stamp(item.createdAt))}</small>${item.open&&v.active!==false?`<div class="action-row">${act('edit-event',v.id,'Modifier',true,`data-event="${e(item.id)}"`)}${item.startDate<=todayISO()?act('return',v.id,item.kind==='primary'?'Terminer l’affectation':'Confirmer le retour / la fin',true,`data-event="${e(item.id)}"`):''}${act('cancel-event',v.id,'Annuler ce suivi',true,`data-event="${e(item.id)}"`)}</div>`:''}</article>`).join('')}<details class="fleet-audit"><summary>Historique des modifications (${audit.length})</summary><ul class="list">${audit.map(item=>`<li><strong>${e(item.action)}</strong><small>${e(stamp(item.createdAt))} · ${e(item.by||'')}</small>${item.changes?.length?`<ul>${item.changes.map(change=>`<li>${e(FIELD_LABELS[change.field]||change.field)} : ${e(auditValue(change.field,change.before))} → ${e(auditValue(change.field,change.after))}</li>`).join('')}</ul>`:''}</li>`).join('')}</ul></details>`;
}
function onAction(event){const b=event.target.closest('[data-action]');if(!b||b.disabled)return;const v=current(b.dataset.vehicle);if(!v)return;const item=history.find(item=>item.id===b.dataset.event);switch(b.dataset.action){case'detail':showDetail(v.id);break;case'edit':editVehicle(v);break;case'event':editEvent(v);break;case'archive':archive(v);break;case'delete-archived':deleteArchived(v);break;case'edit-event':if(item)editEvent(v,item);break;case'return':if(item)finishEvent(v,item);break;case'cancel-event':if(item)finishEvent(v,item,true);break;}}
$('fleet-body').addEventListener('click',onAction);$('fleet-detail').addEventListener('click',onAction);$('fleet-add').addEventListener('click',()=>editVehicle());
$('fleet-category').innerHTML='<option value="">Toutes</option>'+Object.entries(CATEGORIES).map(([value,label])=>`<option value="${value}">${e(label)}</option>`).join('');
for(const id of ['fleet-search','fleet-category','fleet-filter'])$(id).addEventListener(id==='fleet-search'?'input':'change',render);
document.querySelector('.fleet-summary').addEventListener('click',event=>{const b=event.target.closest('[data-filter]');if(b){$('fleet-filter').value=b.dataset.filter;render();}});
$('fleet-export').addEventListener('click',()=>{if(!user||!state.ready)return;const rows=[['Plaque','Catégorie','Utilisation','Localisation habituelle','Situation','Lieu actuel','Modèle','Km','Contrôle technique','Validité carte carburant','Pneus','Changement pneus','Tablette','Radio / ISSI','Remarques','Archivé'],...state.vehicles.map(v=>{const s=vehicleSituation(v,state.events);return [v.plate,CATEGORIES[v.category],v.usage,v.location,s.label,s.location,v.model,v.km,v.inspectionDate,v.fuelDate,TYRES[v.tyres],v.tyresDate,v.tablet,v.radio,v.notes,v.active===false?'oui':'non'];})];downloadFile('vehicules-'+todayISO()+'.csv',csvText(rows),'text/csv;charset=utf-8');});
window.addEventListener('beforeunload',event=>{if(saving||dirty){event.preventDefault();event.returnValue='';}});window.addEventListener('online',render);window.addEventListener('offline',render);window.addEventListener('focus',render);
async function start(){try{const client=await import('./firebase-client.js?v=4');store=client.store;store.subscribe(next=>{state=next;render();});client.watchAuth(next=>{stop();closeDetail();user=next;void refreshPush(next);state={vehicles:[],events:[],ready:false,online:false};$('fleet-body').innerHTML='';if($('fleet-editor').open)$('fleet-editor').close();handler=null;dirty=false;$('fleet-editor-body').replaceChildren();$('fleet-user').textContent=next?.email||'';$('fleet-count').textContent=next?'Chargement…':'Connexion staff requise';if(!next){$('fleet-error').innerHTML='Connexion staff requise. <a href="../index.html">Se connecter depuis l’accueil</a>';$('fleet-error').hidden=false;$('fleet-body').innerHTML='<tr><td colspan="7" class="empty">Connectez-vous avec votre compte staff pour consulter les véhicules.</td></tr>';for(const id of ['fleet-total','fleet-unavailable','fleet-due','fleet-planned'])$(id).textContent='—';updateStatus();return;}$('fleet-error').hidden=true;stop=store.start(showError);});}catch(error){showError(error);}}start();
