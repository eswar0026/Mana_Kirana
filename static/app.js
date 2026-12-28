const $ = s => document.querySelector(s);
let txKind = "CREDIT";
let lang = "en";
let customers = [];
let allTransactions = [];
const translations = {
  en:{tagline:"Simple shop credit ledger",saved:"Data saved",workspace:"SHOP WORKSPACE",hello:"Good evening 👋",subtitle:"Keep every credit and payment clear, in one place.",addCredit:"Add credit",outstanding:"Total outstanding",pendingAcross:"Pending across all customers",customers:"Customers",registered:"Registered customers",creditGiven:"Credit given",paymentsReceived:"Payments received",allTime:"All-time total",customersTitle:"Customers",customerHint:"Find a customer or add someone new.",addCustomer:"Add customer",searchPlaceholder:"Search by name or mobile...",quickEntry:"Quick entry",quickHint:"Record a credit or payment.",voiceTitle:"Try voice entry",voiceHint:"Say: “Ramu ki 200 rupayala appu rayi”",selectCustomer:"Customer",amount:"Amount (₹)",note:"Note (optional)",giveCredit:"Give credit",receivePayment:"Receive payment",saveTransaction:"Save transaction",voicePrivacy:"Voice recognition depends on browser support. Review details before saving.",recentActivity:"Recent activity",recentHint:"Latest entries across your shop.",footer:"A simpler way to keep the shop ledger."},
  te:{tagline:"దుకాణం అప్పుల లెక్కల పుస్తకం",saved:"డేటా భద్రంగా ఉంది",workspace:"దుకాణం పని ప్రదేశం",hello:"శుభ సాయంత్రం 👋",subtitle:"అప్పులు, చెల్లింపుల వివరాలు ఒకేచోట ఉంచండి.",addCredit:"అప్పు నమోదు",outstanding:"మొత్తం రావాల్సినది",pendingAcross:"అన్ని ఖాతాదారుల నుంచి రావాల్సిన మొత్తం",customers:"ఖాతాదారులు",registered:"నమోదైన ఖాతాదారులు",creditGiven:"ఇచ్చిన అప్పు",paymentsReceived:"అందిన చెల్లింపులు",allTime:"మొత్తం",customersTitle:"ఖాతాదారులు",customerHint:"పేరు వెతకండి లేదా కొత్త ఖాతాదారుని చేర్చండి.",addCustomer:"ఖాతాదారుని చేర్చండి",searchPlaceholder:"పేరు లేదా ఫోన్ నంబర్ వెతకండి...",quickEntry:"త్వరిత నమోదు",quickHint:"అప్పు లేదా చెల్లింపును నమోదు చేయండి.",voiceTitle:"మాట్లాడి నమోదు చేయండి",voiceHint:"ఉదాహరణ: “రాము కి 200 రూపాయల అప్పు రాయి”",selectCustomer:"ఖాతాదారు",amount:"మొత్తం (₹)",note:"వివరం (ఐచ్ఛికం)",giveCredit:"అప్పు ఇవ్వండి",receivePayment:"చెల్లింపు తీసుకోండి",saveTransaction:"నమోదు చేయండి",voicePrivacy:"మీ బ్రౌజర్‌లో వాయిస్ సదుపాయం ఉండాలి. సేవ్ చేసే ముందు వివరాలు సరిచూడండి.",recentActivity:"ఇటీవలి లావాదేవీలు",recentHint:"దుకాణంలో ఇటీవల జరిగిన నమోదు.",footer:"దుకాణం లెక్కలు సులభంగా."}
};
function tr(k){return translations[lang][k]||translations.en[k]||k}
function applyLanguage(){document.querySelectorAll("[data-i18n]").forEach(el=>{const k=el.dataset.i18n;el.textContent=tr(k)});document.querySelectorAll("[data-placeholder]").forEach(el=>el.placeholder=tr(el.dataset.placeholder));$("#langBtn").textContent=lang==="en"?"తెలుగు":"English"}
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2400)}
function money(n){return "₹"+Number(n||0).toLocaleString("en-IN",{maximumFractionDigits:2})}
async function api(url,opts={}){const r=await fetch(url,{headers:{"Content-Type":"application/json"},...opts});const data=await r.json();if(!r.ok)throw new Error(data.error||"Something went wrong");return data}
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
 $("#customerList").innerHTML=filtered.length?filtered.map(c=>`<div class="customer-row"><div class="customer-info"><div class="avatar">${escapeHtml(c.name[0].toUpperCase())}</div><div><b>${escapeHtml(c.name)}</b><small>${escapeHtml(c.mobile||"No mobile number")}</small></div></div><div class="balance ${c.balance>0?"pending":"clear"}"><b>${money(c.balance)}</b><small>${c.balance>0?"PENDING":"CLEAR"}</small></div><button class="outline" onclick="showCustomer(${c.id})">View</button></div>`).join(""):`<p class="empty">No customers found. Add your first customer.</p>`;
}
function renderSelect(){const old=$("#txCustomer").value;$("#txCustomer").innerHTML='<option value="">Select customer</option>'+customers.map(c=>`<option value="${c.id}">${escapeHtml(c.name)} — ${money(c.balance)}</option>`).join("");if(customers.some(c=>String(c.id)===old))$("#txCustomer").value=old}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function loadRecent(){
 allTransactions=[];for(const c of customers){const data=await api(`/api/customers/${c.id}/transactions`);data.transactions.filter(t=>!t.deleted).forEach(t=>allTransactions.push({...t,customer_name:c.name}))}
 allTransactions.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)||b.id-a.id);
 $("#recentList").innerHTML=allTransactions.length?allTransactions.slice(0,8).map(t=>txRow(t)).join(""):'<p class="empty">No transactions yet. Add a credit or payment to get started.</p>';
}
function txRow(t){const date=new Date(t.created_at);return `<div class="tx-row"><div><b>${escapeHtml(t.customer_name||"Customer")}</b><small>${date.toLocaleDateString()} · ${date.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</small></div><div class="${t.kind.toLowerCase()}">${t.kind==="CREDIT"?"Credit":"Payment"}</div><b>${money(t.amount)}</b><div class="tx-actions"><button onclick="editTx(${t.id},${t.amount},'${t.kind}')">Edit</button><button onclick="undoTx(${t.id})">Undo</button></div></div>`}
function openModal(html){$("#modalContent").innerHTML=html;$("#modal").classList.remove("hidden")}
function closeModal(){$("#modal").classList.add("hidden")}
function addCustomerModal(){openModal(`<h2>Add customer</h2><p>Enter the customer's name. Mobile number is optional.</p><div class="field"><label>Name</label><input id="newName" placeholder="e.g. Ramu"></div><div class="field"><label>Mobile number (optional)</label><input id="newMobile" inputmode="numeric" placeholder="10-digit mobile number"></div><button class="primary full" onclick="createCustomer()">Save customer</button>`)}
async function createCustomer(){try{const name=$("#newName").value.trim(),mobile=$("#newMobile").value.trim();if(!name)return toast("Please enter a customer name");await api("/api/customers",{method:"POST",body:JSON.stringify({name,mobile})});closeModal();toast("Customer added successfully");await refresh()}catch(e){toast(e.message)}}
async function showCustomer(id){const c=customers.find(x=>x.id===id);const d=await api(`/api/customers/${id}/transactions`);openModal(`<h2>${escapeHtml(c.name)}</h2><p>${escapeHtml(c.mobile||"No mobile number")} · Current balance: <b>${money(d.balance)}</b></p><h3 style="font-size:12px;margin-top:20px">Transaction history</h3>${d.transactions.map(t=>`<div class="history-item"><b class="${t.kind.toLowerCase()}">${t.kind==="CREDIT"?"Credit":"Payment"} · ${money(t.amount)}</b><small>${new Date(t.created_at).toLocaleString()} ${t.note?"· "+escapeHtml(t.note):""}</small>${t.deleted?`<small>Undone (not counted in balance)</small><button class="outline" onclick="restoreTx(${t.id},${id})">Restore</button>`:""}</div>`).join("")||'<p>No transactions yet.</p>'}`)}
function setKind(k){txKind=k;$("#creditTab").classList.toggle("selected",k==="CREDIT");$("#paymentTab").classList.toggle("selected",k==="PAYMENT")}
async function saveTransaction(){const btn=$("#saveTx");if(btn.disabled)return;try{const customer_id=$("#txCustomer").value,amount=$("#amount").value;if(!customer_id)return toast("Please select a customer");if(!amount||Number(amount)<=0)return toast("Enter an amount greater than zero");btn.disabled=true;const payload={customer_id,amount,kind:txKind,note:$("#note").value};const saved=await api("/api/transactions",{method:"POST",body:JSON.stringify(payload)});const c=customers.find(x=>x.id===Number(customer_id));const msg=`${c.name}: ${txKind==="CREDIT"?"credit added":"payment received"} ${money(amount)}. New balance ${money(saved.balance)}.`;toast(msg);speak(msg);$("#amount").value="";$("#note").value="";await refresh()}catch(e){toast(e.message)}finally{btn.disabled=false}}
async function editTx(id,amount,kind){openModal(`<h2>Edit transaction</h2><p>Correct the amount or transaction type. The ledger balance will be recalculated.</p><div class="field"><label>Amount (₹)</label><input id="editAmount" type="number" min="1" step=".01" value="${amount}"></div><div class="field"><label>Type</label><select id="editKind"><option value="CREDIT" ${kind==="CREDIT"?"selected":""}>Credit</option><option value="PAYMENT" ${kind==="PAYMENT"?"selected":""}>Payment</option></select></div><button class="primary full" onclick="saveEdit(${id})">Save correction</button>`)}
async function saveEdit(id){try{await api(`/api/transactions/${id}`,{method:"PATCH",body:JSON.stringify({amount:$("#editAmount").value,kind:$("#editKind").value})});closeModal();toast("Transaction corrected");await refresh()}catch(e){toast(e.message)}}
async function undoTx(id){try{const r=await api(`/api/transactions/${id}/undo`,{method:"POST"});toast(r.status==="undone"?"Transaction undone. You can restore it from customer history.":"Transaction restored");await refresh()}catch(e){toast(e.message)}}
async function restoreTx(id,customerId){try{await api(`/api/transactions/${id}/undo`,{method:"POST"});toast("Transaction restored");await refresh();await showCustomer(customerId)}catch(e){toast(e.message)}}
function speak(message){if("speechSynthesis"in window){const u=new SpeechSynthesisUtterance(message);u.lang=lang==="te"?"te-IN":"en-IN";speechSynthesis.speak(u)}}
function startVoice(){
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){toast("Voice input is not supported in this browser. Try Chrome.");return}
 const rec=new SR();rec.lang=lang==="te"?"te-IN":"en-IN";rec.interimResults=false;rec.maxAlternatives=1;toast("Listening… say customer name and amount");
 rec.onresult=e=>{const text=e.results[0][0].transcript;parseVoice(text);};
 rec.onerror=()=>toast("Could not hear clearly. Please try again.");
 rec.start();
}
function parseVoice(text){
 const lower=text.toLowerCase().replace(/(\d),(?=\d)/g,"$1");const amountMatch=lower.match(/\d+(?:\.\d+)?/);if(!amountMatch){toast("I couldn't hear the amount. Please enter it manually.");return}
 const amount=amountMatch[0];const customer=customers.find(c=>lower.includes(c.name.toLowerCase()));if(!customer){toast("Customer not found in your list. Please select the customer manually.");return}
 const isPayment=/paid|payment|received|చెల్లింపు|కట్టాడు|ఇచ్చాడు/.test(lower);setKind(isPayment?"PAYMENT":"CREDIT");$("#txCustomer").value=customer.id;$("#amount").value=amount;$("#note").value="Voice entry";
 const summary=`Please confirm: ${customer.name}, ${isPayment?"payment":"credit"}, ${money(amount)}. Press Save transaction to record.`;toast(summary);speak(summary);
}
$("#langBtn").onclick=()=>{lang=lang==="en"?"te":"en";applyLanguage()};
$("#addCustomerBtn").onclick=addCustomerModal;$("#quickCredit").onclick=()=>{$("#txCustomer").focus();$("#amount").focus()};
$("#closeModal").onclick=closeModal;$("#modal").onclick=e=>{if(e.target.id==="modal")closeModal()};
$("#search").oninput=renderCustomers;$("#creditTab").onclick=()=>setKind("CREDIT");$("#paymentTab").onclick=()=>setKind("PAYMENT");$("#saveTx").onclick=saveTransaction;$("#voiceBtn").onclick=startVoice;
document.querySelectorAll("[data-amount]").forEach(b=>b.onclick=()=>$("#amount").value=b.dataset.amount);
applyLanguage();refresh();
