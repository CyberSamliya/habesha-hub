(function(){"use strict";
// Add a listing, report a problem, or ask about business services.
// Adding and reporting finish in the private Google Form: the visitor answers the first questions here and the
// form opens with them already filled in, so nothing is typed twice. Business services keep their email draft.
var q=new URLSearchParams(location.search);
// Support links already shared before dedicated inquiry types existed.
if(q.get('type')==='contact'){
 if(q.get('name')==='City or Category Sponsor inquiry'){q.set('type','sponsorship');q.delete('name');}
 if(q.get('name')==='Website and Digital Services inquiry'||q.get('name')==='Business services consultation'){q.set('type','digital');q.delete('name');}
}
// The Google Form's request types, word for word: a prefilled choice only works when the words match exactly.
var map={sponsorship:"City or Category Sponsor inquiry",digital:"Website & Digital Services quote",add:"Add a business or organization",church:"Add a church",professional:"Add a professional",housing:"Add housing",correction:"Correct a listing",claim:"Claim a listing",closed:"Report closed or moved",scam:"Report a housing scam or safety issue",remove:"Request removal",event:"Submit an event",contact:"General question or contact"};
var FORM="https://docs.google.com/forms/d/e/1FAIpQLSfk9KdeowBKfEt_6edfqKAgMBkuQ9NnJ3jJ4-2lBHf8joMosA/viewform";
var ENTRY={type:"entry.2143705137",name:"entry.1710451381",city:"entry.860530315",state:"entry.447872666",id:"entry.1798896994"};
var ADD=['add','church','housing','event'],REPORT=['correction','closed','claim','remove','scam','contact'],BUSINESS=['sponsorship','digital'];
function formUrl(v){
 var p=new URLSearchParams();p.set("usp","pp_url");
 if(map[v.type])p.set(ENTRY.type,map[v.type]);
 if(v.name)p.set(ENTRY.name,v.name.slice(0,120));
 if(v.city)p.set(ENTRY.city,v.city.slice(0,80));
 if(v.state)p.set(ENTRY.state,v.state.slice(0,80));
 if(v.id)p.set(ENTRY.id,v.id.slice(0,80));
 return FORM+"?"+p.toString();
}
var given=q.get('type')||'';
// "Open the form directly" keeps what the link brought (such as a listing ID) and nothing typed on this page.
var direct=document.getElementById('directForm');
if(direct)direct.href=formUrl({type:given,name:q.get('name'),city:q.get('city'),state:q.get('state'),id:q.get('id')});
var form=document.getElementById('intakeForm');
if(!form)return;
var byId=function(id){return document.getElementById(id);};
var typeField=byId('intakeType'),nameField=byId('intakeName'),cityField=byId('intakeCity'),stateField=byId('intakeState');
var mode=BUSINESS.includes(given)?'business':REPORT.includes(given)?'report':'add';
var NAME_LABEL={add:'Business name',church:'Church or organization name',housing:'Short title for your post',event:'Event name'};
var states=['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','District of Columbia','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming'];
states.forEach(function(s){var o=document.createElement('option');o.value=s;o.textContent=s;stateField.append(o);});
if(mode!=='add')(mode==='report'?REPORT:BUSINESS).forEach(function(k){var o=document.createElement('option');o.value=k;o.textContent=map[k];typeField.append(o);});
if(mode!=='add')typeField.value=given;
nameField.value=(q.get('name')||'').slice(0,120);cityField.value=(q.get('city')||'').slice(0,80);stateField.value=q.get('state')||'';
var choice=function(v){return form.querySelector('#addChoices input[value="'+v+'"]');};
if(mode==='add'){var start=given==='professional'?'add':given;if(ADD.includes(start))choice(start).checked=true;byId('isProfessional').checked=given==='professional';}
var picked=function(){var c=form.querySelector('#addChoices input:checked');return c?c.value:'';};
var business=function(){return mode==='business';};
// The request type the Google Form receives. A licensed professional is a business with the box ticked;
// a community organization that is not a church uses the form's business or organization type.
function requestType(){
 if(mode!=='add')return typeField.value;
 var c=picked();
 if(c==='add')return byId('isProfessional').checked?'professional':'add';
 if(c==='church'){var kind=form.querySelector('#orgKind input:checked');return kind&&kind.value==='org'?'add':'church';}
 return c;
}
var listings=window.HABESHA_LISTINGS||[];
function cities(){
 byId('intakeCities').replaceChildren();
 var names=Array.from(new Set(listings.filter(function(l){return l.state===stateField.value&&!['closed','duplicate'].includes(l.status);}).flatMap(function(l){return [l.city,l.metro];}).filter(Boolean))).sort();
 names.forEach(function(name){var o=document.createElement('option');o.value=name;byId('intakeCities').append(o);});
 byId('cityHelp').textContent=stateField.value?(names.length?'Choose a suggested city, or type any city.':'No suggested cities for this state yet. Type your city.'):'Choose a state first to see suggested cities. You can also type any city.';
}
stateField.addEventListener('change',function(){cityField.value='';cities();});cities();
Array.from(new Set(listings.map(function(l){return l.category;}).filter(Boolean))).sort().forEach(function(name){var o=document.createElement('option');o.value=name;o.textContent=name;byId('sponsorCategory').append(o);});
function placement(){var category=typeField.value==='sponsorship'&&byId('sponsorPlacement').value==='category';byId('categoryLabel').hidden=!category;byId('sponsorCategory').required=category;}
byId('sponsorPlacement').addEventListener('change',placement);
function show(id,on){byId(id).hidden=!on;}
function layout(){
 var add=mode==='add',report=mode==='report',biz=business(),sponsor=typeField.value==='sponsorship',c=picked();
 show('addChoices',add);form.querySelectorAll('#addChoices input').forEach(function(i){i.disabled=!add;});
 show('proField',add&&c==='add');byId('isProfessional').disabled=!(add&&c==='add');
 show('orgKind',add&&c==='church');form.querySelectorAll('#orgKind input').forEach(function(i){i.disabled=!(add&&c==='church');});
 show('typeField',!add);typeField.disabled=add;byId('typeLabel').textContent=report?'What do you need?':'Request type';
 byId('nameLabel').textContent=add?(NAME_LABEL[c]||'Name'):report?'Listing name':'Business name';
 var hint=add&&c==='housing';show('nameHint',hint);byId('nameHint').textContent=hint?'For example: Room for rent near downtown. Do not include a home address.':'';
 if(hint)nameField.setAttribute('aria-describedby','nameHint');else nameField.removeAttribute('aria-describedby');
 nameField.autocomplete=add&&(c==='housing'||c==='event')?'off':'organization';
 // A new listing needs a name, state and city; a business inquiry needs its own fields; a report needs nothing more.
 nameField.required=add||biz;stateField.required=add||biz;cityField.required=add||biz;
 show('businessFields',biz);show('sponsorFields',sponsor);show('digitalFields',biz&&!sponsor);
 for(var id of ['contactName','contactEmail'])byId(id).required=biz;
 byId('businessFields').querySelectorAll('input,select').forEach(function(field){field.disabled=!biz||(field.closest('#sponsorFields')&&!sponsor)||(field.closest('#digitalFields')&&sponsor);});
 show('detailsField',biz);byId('intakeDetails').disabled=!biz;byId('intakeDetails').required=biz;
 byId('submitIntake').textContent=biz?'Review request':'Continue to Google Form';
 show('nextSteps',!biz);show('nextReview',add);show('nextReport',report);
 // Listing statuses apply to businesses, churches and organizations, not to room posts or events.
 show('nextStatus',add&&!['housing','event'].includes(c));
 show('googleNotice',!biz);show('directFormDetails',!biz);show('switchMode',!biz);show('draftInstructions',biz);
 if(add){byId('switchText').textContent='Need to fix or report a listing instead?';byId('switchLink').textContent='Report a problem';byId('switchLink').setAttribute('href','submission.html?type=correction');}
 if(report){byId('switchText').textContent='Want to add something new instead?';byId('switchLink').textContent='Add a listing';byId('switchLink').setAttribute('href','submission.html');}
 byId('submissionTitle').textContent=add?'Add a listing':report?'Fix a listing or report a problem':sponsor?'Ask about City or Category Sponsorship':'Request a Website & Digital Services quote';
 byId('submissionIntro').textContent=add?'Choose what you are adding, then answer 3 short questions. The Google Form opens with your answers already filled in, so you do not type them twice.':report?'Tell us which listing it is. The Google Form opens with these answers already filled in, so you do not type them twice.':'Tell us about your business and goals. Review your inquiry, then send it through your email app. Nothing is sent automatically.';
 byId('privacyNotice').textContent=biz?'Private inquiry: Send your request to advertise@habeshahubusa.com. Contact details are used for follow-up. Do not include payment details or sensitive personal information.':'We review everything before it is published, and we use contact details only to reply to you. Do not send passwords, ID or bank numbers, medical details or a home address.';
 byId('draftInstructions').textContent=biz?'Your draft stays on this page until you open an email draft and send it. You can also copy the summary into an email to advertise@habeshahubusa.com.':'';
 byId('businessIntro').textContent=!biz?'':sponsor?'Introductory sponsorship: $75 per 30 days, one-time. Choose a city or a category. Placement and availability must be confirmed before payment.':'The starter website package is $399: up to 5 pages, mobile-friendly, contact form, basic SEO setup and one round of revisions. Larger projects are quoted separately. Tell us what you need; scope and price are confirmed before payment or work begins.';
 byId('intakeDetails').placeholder=!biz?'':sponsor?'Describe your audience, sponsorship goals and preferred duration.':'Describe your business, pages or features needed, and what you want to improve.';
 byId('intakeReview').hidden=true;placement();
}
typeField.addEventListener('change',layout);
form.querySelectorAll('#addChoices input,#orgKind input').forEach(function(i){i.addEventListener('change',layout);});
layout();
form.addEventListener('input',function(){byId('intakeReview').hidden=true;byId('intakeStatus').textContent='';});
form.addEventListener('submit',function(e){
 e.preventDefault();
 if(!business()){
  // Only a report about an existing listing carries its listing ID; a new listing has none yet.
  location.assign(formUrl({type:requestType(),name:nameField.value.trim(),city:cityField.value.trim(),state:stateField.value,id:mode==='report'?q.get('id'):''}));
  return;
 }
 var sponsor=typeField.value==='sponsorship';
 var summary=[sponsor?'City or Category Sponsor inquiry':'Website & Digital Services quote',
  'Business: '+nameField.value,'Contact: '+byId('contactName').value,'Email: '+byId('contactEmail').value,
  'Location: '+cityField.value+', '+stateField.value,'Website: '+(byId('businessWebsite').value||'None provided')]
  .concat(sponsor?['Placement: '+byId('sponsorPlacement').value].concat(byId('sponsorPlacement').value==='category'?['Category: '+byId('sponsorCategory').value]:[]).concat(['Preferred start: '+(byId('sponsorStart').value||'Flexible')]):['Service: '+byId('digitalService').value,'Budget: '+byId('digitalBudget').value,'Timeline: '+byId('digitalTimeline').value])
  .concat(['Details: '+byId('intakeDetails').value]).join('\n');
 byId('emailInquiry').href='mailto:advertise@habeshahubusa.com?subject='+encodeURIComponent((sponsor?'Sponsorship inquiry: ':'Digital services quote: ')+nameField.value)+'&body='+encodeURIComponent(summary);
 byId('intakeSummary').value=summary;byId('intakeReview').hidden=false;byId('intakeReview').focus();
});
byId('copyIntake').addEventListener('click',async function(){var field=byId('intakeSummary');try{await navigator.clipboard.writeText(field.value);byId('intakeStatus').textContent='Summary copied. Paste it into an email to advertise@habeshahubusa.com.';}catch(err){field.focus();field.select();byId('intakeStatus').textContent='Select and copy the summary, then email it to advertise@habeshahubusa.com.';}});
})();
