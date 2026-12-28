const $ = s => document.querySelector(s);
let txKind = "CREDIT";
const LANGS = ["en","te","hi","ta","kn","ml"];
let lang = "en";
try{const s=localStorage.getItem("mk-lang");if(LANGS.includes(s))lang=s}catch(e){}
let customers = [];
let allTransactions = [];
function tr(k,v={}){let s=translations[lang][k]||translations.en[k]||k;for(const p in v)s=s.replace("{"+p+"}",()=>v[p]);return s}
// Server errors arrive in English; show them in the chosen language.
function trError(msg){const k=Object.keys(translations.en).find(k=>translations.en[k]===msg);return k?tr(k):msg}
function applyLanguage(){document.documentElement.lang=lang;document.querySelectorAll("[data-i18n]").forEach(el=>el.textContent=tr(el.dataset.i18n));document.querySelectorAll("[data-placeholder]").forEach(el=>el.placeholder=tr(el.dataset.placeholder));$("#voiceBtn").title=tr("startVoice");$("#langSelect").value=lang;renderCustomers();renderSelect();renderRecent()}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function money(n){return "₹"+Number(n||0).toLocaleString("en-IN",{maximumFractionDigits:2})}
async function api(url,opts={}){const r=await fetch(url,{headers:{"Content-Type":"application/json"},...opts});const data=await r.json();if(!r.ok)throw new Error(trError(data.error||"Something went wrong"));return data}
async function refresh(){
  try{
    const [summary,cs]=await Promise.all([api("/api/summary"),api("/api/customers")]);
    customers=cs;$("#outstanding").textContent=money(summary.outstanding);$("#customerCount").textContent=summary.customer_count;$("#creditTotal").textContent=money(summary.credit_total);$("#paymentTotal").textContent=money(summary.payment_total);
    renderCustomers();renderSelect();await loadRecent();
  }catch(e){toast(e.message)}
}
function renderCustomers(){
 const q=$("#search").value.toLowerCase();
 const filtered=customers.filter(c=>c.name.toLowerCase().includes(q)||(c.mobile||"").includes(q));
 $("#customerList").innerHTML=filtered.length?filtered.map(c=>`<div class="customer-row"><div class="customer-info"><div class="avatar">${escapeHtml(c.name[0].toUpperCase())}</div><div><b>${escapeHtml(c.name)}</b><small>${escapeHtml(c.mobile||tr("noMobile"))}</small></div></div><div class="balance ${c.balance>0?"pending":"clear"}"><b>${money(c.balance)}</b><small>${c.balance>0?tr("pending"):tr("clear")}</small></div><div class="row-actions"><button class="outline" onclick="showCustomer(${c.id})">${tr("view")}</button><button class="outline danger" onclick="deleteCustomerModal(${c.id})">${tr("delete")}</button></div></div>`).join(""):`<p class="empty">${tr("noCustomers")}</p>`;
}
function renderSelect(){const old=$("#txCustomer").value;$("#txCustomer").innerHTML=`<option value="">${tr("chooseCustomer")}</option>`+customers.map(c=>`<option value="${c.id}">${escapeHtml(c.name)} — ${money(c.balance)}</option>`).join("");if(customers.some(c=>String(c.id)===old))$("#txCustomer").value=old}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function loadRecent(){
 allTransactions=[];for(const c of customers){const data=await api(`/api/customers/${c.id}/transactions`);data.transactions.filter(t=>!t.deleted).forEach(t=>allTransactions.push({...t,customer_name:c.name}))}
 allTransactions.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)||b.id-a.id);
 renderRecent();
}
function renderRecent(){
 $("#recentList").innerHTML=allTransactions.length?allTransactions.slice(0,8).map(t=>txRow(t)).join(""):`<p class="empty">${tr("noTx")}</p>`;
}
function txRow(t){const date=new Date(t.created_at);return `<div class="tx-row"><div><b>${escapeHtml(t.customer_name||tr("selectCustomer"))}</b><small>${date.toLocaleDateString()} · ${date.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</small></div><div class="${t.kind.toLowerCase()}">${t.kind==="CREDIT"?tr("credit"):tr("payment")}</div><b>${money(t.amount)}</b><div class="tx-actions"><button onclick="editTx(${t.id},${t.amount},'${t.kind}')">${tr("edit")}</button><button onclick="undoTx(${t.id})">${tr("undo")}</button></div></div>`}
function openModal(html){$("#modalContent").innerHTML=html;$("#modal").classList.remove("hidden")}
function closeModal(){$("#modal").classList.add("hidden")}
function addCustomerModal(){openModal(`<h2>${tr("addCustomer")}</h2><p>${tr("addHelp")}</p><div class="field"><label>${tr("name")}</label><input id="newName" placeholder="${tr("namePh")}"></div><div class="field"><label>${tr("mobile")}</label><input id="newMobile" inputmode="numeric" placeholder="${tr("mobilePh")}"></div><button class="primary full" onclick="createCustomer()">${tr("saveCustomer")}</button>`)}
function deleteCustomerModal(id){const c=customers.find(x=>x.id===id);if(c.balance>0)return toast(tr("cannotDelete"));openModal(`<h2>${tr("deleteTitle")}</h2><p><b>${escapeHtml(c.name)}</b></p><p>${tr("deleteWarn")}</p><button class="primary full danger-fill" onclick="deleteCustomer(${id})">${tr("deleteYes")}</button><button class="outline full" onclick="closeModal()">${tr("cancel")}</button>`)}
async function deleteCustomer(id){try{await api(`/api/customers/${id}`,{method:"DELETE"});closeModal();toast(tr("deleted"));await refresh()}catch(e){toast(e.message)}}
async function createCustomer(){try{const name=$("#newName").value.trim(),mobile=$("#newMobile").value.trim();if(!name)return toast(tr("enterName"));await api("/api/customers",{method:"POST",body:JSON.stringify({name,mobile})});closeModal();toast(tr("added"));await refresh()}catch(e){toast(e.message)}}
async function showCustomer(id){const c=customers.find(x=>x.id===id);const d=await api(`/api/customers/${id}/transactions`);openModal(`<h2>${escapeHtml(c.name)}</h2><p>${escapeHtml(c.mobile||tr("noMobile"))} · ${tr("balance")}: <b>${money(d.balance)}</b></p><h3 style="font-size:12px;margin-top:20px">${tr("history")}</h3>${d.transactions.map(t=>`<div class="history-item"><b class="${t.kind.toLowerCase()}">${t.kind==="CREDIT"?tr("credit"):tr("payment")} · ${money(t.amount)}</b><small>${new Date(t.created_at).toLocaleString()} ${t.note?"· "+escapeHtml(t.note):""}</small>${t.deleted?`<small>${tr("undoneNote")}</small><button class="outline" onclick="restoreTx(${t.id},${id})">${tr("restore")}</button>`:""}</div>`).join("")||`<p>${tr("noTxShort")}</p>`}`)}
function setKind(k){txKind=k;$("#creditTab").classList.toggle("selected",k==="CREDIT");$("#paymentTab").classList.toggle("selected",k==="PAYMENT")}
async function saveTransaction(){const btn=$("#saveTx");if(btn.disabled)return;try{const customer_id=$("#txCustomer").value,amount=$("#amount").value;if(!customer_id)return toast(tr("selectFirst"));if(!amount||Number(amount)<=0)return toast(tr("amountPositive"));btn.disabled=true;const payload={customer_id,amount,kind:txKind,note:$("#note").value};const saved=await api("/api/transactions",{method:"POST",body:JSON.stringify(payload)});const c=customers.find(x=>x.id===Number(customer_id));const msg=tr(txKind==="CREDIT"?"creditSaved":"paymentSaved",{name:c.name,amount:money(amount),balance:money(saved.balance)});toast(msg);speak(msg);$("#amount").value="";$("#note").value="";await refresh()}catch(e){toast(e.message)}finally{btn.disabled=false}}
async function editTx(id,amount,kind){openModal(`<h2>${tr("editTitle")}</h2><p>${tr("editHelp")}</p><div class="field"><label>${tr("amount")}</label><input id="editAmount" type="number" min="1" step=".01" value="${amount}"></div><div class="field"><label>${tr("type")}</label><select id="editKind"><option value="CREDIT" ${kind==="CREDIT"?"selected":""}>${tr("credit")}</option><option value="PAYMENT" ${kind==="PAYMENT"?"selected":""}>${tr("payment")}</option></select></div><button class="primary full" onclick="saveEdit(${id})">${tr("saveCorrection")}</button>`)}
async function saveEdit(id){try{await api(`/api/transactions/${id}`,{method:"PATCH",body:JSON.stringify({amount:$("#editAmount").value,kind:$("#editKind").value})});closeModal();toast(tr("corrected"));await refresh()}catch(e){toast(e.message)}}
async function undoTx(id){try{const r=await api(`/api/transactions/${id}/undo`,{method:"POST"});toast(r.status==="undone"?tr("undoneMsg"):tr("restoredMsg"));await refresh()}catch(e){toast(e.message)}}
async function restoreTx(id,customerId){try{await api(`/api/transactions/${id}/undo`,{method:"POST"});toast(tr("restoredMsg"));await refresh();await showCustomer(customerId)}catch(e){toast(e.message)}}
function speak(message){if("speechSynthesis"in window){const u=new SpeechSynthesisUtterance(message);u.lang=lang+"-IN";speechSynthesis.speak(u)}}
function startVoice(){
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){toast(tr("noVoice"));return}
 const rec=new SR();rec.lang=lang+"-IN";rec.interimResults=false;rec.maxAlternatives=1;toast(tr("listening"));
 rec.onresult=e=>{const text=e.results[0][0].transcript;parseVoice(text);};
 rec.onerror=()=>toast(tr("notHeard"));
 rec.start();
}
function parseVoice(text){
 const lower=text.toLowerCase().replace(/(\d),(?=\d)/g,"$1");const amountMatch=lower.match(/\d+(?:\.\d+)?/);if(!amountMatch){toast(tr("noAmount"));return}
 const amount=amountMatch[0];const customer=customers.find(c=>lower.includes(c.name.toLowerCase()));if(!customer){toast(tr("noMatch"));return}
 const isPayment=/paid|payment|received|చెల్లింపు|కట్టాడు|ఇచ్చాడు|भुगतान|चुकाया|जमा|செலுத்த|கட்டினார்|ಪಾವತಿ|ಕಟ್ಟಿದ|അടച്ചു|പേയ്‌മെന്റ്/.test(lower);setKind(isPayment?"PAYMENT":"CREDIT");$("#txCustomer").value=customer.id;$("#amount").value=amount;$("#note").value="Voice entry";
 const summary=tr("confirmVoice",{name:customer.name,kind:tr(isPayment?"payment":"credit"),amount:money(amount)});toast(summary);speak(summary);
}
$("#langSelect").onchange=e=>{lang=e.target.value;try{localStorage.setItem("mk-lang",lang)}catch(err){}applyLanguage()};
$("#addCustomerBtn").onclick=addCustomerModal;$("#quickCredit").onclick=()=>{$("#txCustomer").focus();$("#amount").focus()};
$("#closeModal").onclick=closeModal;$("#modal").onclick=e=>{if(e.target.id==="modal")closeModal()};
$("#search").oninput=renderCustomers;$("#creditTab").onclick=()=>setKind("CREDIT");$("#paymentTab").onclick=()=>setKind("PAYMENT");$("#saveTx").onclick=saveTransaction;$("#voiceBtn").onclick=startVoice;
document.querySelectorAll("[data-amount]").forEach(b=>b.onclick=()=>$("#amount").value=b.dataset.amount);
applyLanguage();refresh();
