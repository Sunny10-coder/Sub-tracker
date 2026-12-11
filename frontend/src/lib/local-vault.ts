/** Local-only SubMind data engine. Never sends private imports to a server.
 * A separate FastAPI URL remains optional for advanced AI and web-search services.
 * Android stores this JSON in app-private storage; this is NOT an encrypted backup.
 */
import { cleanFolderName, folderKey, linkFolder } from "@/src/lib/link-folders";
import { storage } from "@/src/utils/storage";
import { classifyLink, canonicalUrl, graphFromVault, inferCategory, inferTags } from "@/src/lib/vault-intelligence";
import { MIN_CONFIDENCE, CLASSIFIER_VERSION, classifyMail } from "@/src/lib/gmail-classifier";
import { applyMailCandidate } from "@/src/lib/mail-reconciliation";
import type { MailCandidate } from "@/src/lib/gmail-classifier";
import { fetchGitHubSnapshot, repoUpdates, buildFollowUpSuggestions } from "@/src/lib/smart-companion";

export const LOCAL_VAULT_KEY = "submind.private.import.v1";
type Dict = Record<string, any>;
type Vault = { schema: string; subscriptions: Dict[]; accounts: Dict[]; watchlist: Dict[];
  promo_codes: Dict[]; mail_activity: Dict[]; review_queue: Dict[]; prompts: Dict[]; mailboxes: Dict[]; promo_sources: Dict[]; promo_findings: Dict[];
  benefits: Dict[]; links: Dict[]; link_folders: Dict[]; reminders: Dict[]; notes: Dict[]; price_snapshots: Dict[]; smart_tasks: Dict[]; settings: Dict; imported_at?: string };
const EMPTY:Vault={schema:"submind-import-v1",subscriptions:[],accounts:[],watchlist:[],
 promo_codes:[],mail_activity:[],review_queue:[],prompts:[],mailboxes:[],promo_sources:[],promo_findings:[],benefits:[],links:[],link_folders:[],reminders:[],notes:[],price_snapshots:[],smart_tasks:[],
 settings:{currency:"AED",ai_enabled:true,price_monitoring:false,auto_add_threshold:0.95}};

function lower(s:any):string{return String(s||"").toLowerCase()}
function normalized(s:any):string{return lower(s).replace(/[^a-z0-9]/g,"")}
function string(s:any):string{return typeof s==="string"?s.trim():""}
function asArray(x:any):Dict[]{return Array.isArray(x)?x.filter(v=>v&&typeof v==="object"):[]}
function copy(v:Vault):Vault{
 const merged={...EMPTY,...v,settings:{...EMPTY.settings,...v.settings}};
 for(const k of ["subscriptions","accounts","watchlist","promo_codes","mail_activity","review_queue","prompts","mailboxes","promo_sources","promo_findings","benefits","links","link_folders","reminders","notes","price_snapshots","smart_tasks"] as const) {
  (merged as any)[k]=asArray((v as any)[k]);
 }
 return merged;
}
function ident(s:Dict):string{return [normalized(s.provider||s.Provider||s.Service),
 normalized(s.product||s.Product),normalized(s.plan||s.Plan),
 normalized(s.account_email||s.email||s["Stated account email"]),
 string(s.mailbox_email||s.Mailbox).toLowerCase()].join("|")}
function pickVal(s:Dict,k:string,other?:string):any{return s[k] ?? (other?s[other]:undefined)}
function normalizeSub(s:Dict):Dict{
 const status=string(s.status||s.Status);
 const allowed=["Active","Trial","Paused","Cancelled","Expired","Unknown"];
 return {...s,provider:pickVal(s,"provider","Provider")||"Unknown",
  plan:pickVal(s,"plan","Plan")||"",product:pickVal(s,"product","Product")||s.provider,
  status:allowed.includes(status)?status:"Unknown",
  account_email:string(s.account_email).toLowerCase(),
  price:s.price===null || s.price===undefined || s.price===""?null:Number(s.price),
  currency:string(s.currency||s.Currency).toUpperCase(),
  billing_cycle:string(s.billing_cycle||s["Billing cycle"]||"unknown").toLowerCase(),
  renewal_date:s.renewal_date||s["Renewal / expiry"]||null,
  category:s.category||s.Category||"Other",
  id:string(s.id)||"loc-"+normalized(ident(s))};
}
function normalizeAccount(a:Dict):Dict{return {...a,id:a.id||"locacct-"+normalized(a.provider+"|"+a.email),
 provider:a.provider||a.Provider||"Unknown",email:string(a.email).toLowerCase(),status:a.status||"Needs confirmation"}}
function normalizeWatch(a:Dict):Dict{return {...a,id:a.id||"watch-"+normalized(a.Provider+"|"+a.Plan),
 provider:a.provider||a.Provider||"Unknown",plan:a.plan||a.Plan||"",
 price:a.price??a.Price??null,currency:a.currency||a.Currency||"",
 billing_cycle:a.billing_cycle||a["Billing cycle"]||"unknown",status:a.status||a.Status||"Watching"}}
function normalizePromo(a:Dict):Dict{return {...a,id:a.id||"promo-"+normalized(a.Service+"|"+a.Code),
 provider:a.provider||a.Service||"Unknown",code:a.code||a.Code||"",
 discount_text:a.discount_text||a.Discount||"",verified:a.verified===true,source:a.source||a.Source||"Excel"}}
// Account IDs are authoritative. Fallback matching requires a known provider/email pair.
function accountFor(v:Vault,sub:Dict):Dict|undefined{
 const id=string(sub.account_id);
 if(id){const match=v.accounts.find(a=>String(a.id)===id);if(match)return match;}
 const email=string(sub.account_email).toLowerCase();
 return email?v.accounts.find(a=>normalized(a.provider)===normalized(sub.provider)&&
   string(a.email).toLowerCase()===email):undefined;
}
function belongsToAccount(sub:Dict,account:Dict):boolean{
 if(string(sub.account_id))return String(sub.account_id)===String(account.id);
 const email=string(sub.account_email).toLowerCase();
 return !!email&&email===string(account.email).toLowerCase()&&
   normalized(sub.provider)===normalized(account.provider);
}
function connectAccount(v:Vault,sub:Dict,createIfMissing=false):void{
 let account=accountFor(v,sub);
 const email=string(sub.account_email).toLowerCase();
 if(account&&(normalized(account.provider)!==normalized(sub.provider)||
   (email&&string(account.email).toLowerCase()!==email)))account=undefined;
 if(!account&&createIfMissing){
   account=normalizeAccount({id:"acct-"+uid(),provider:sub.provider,email:string(sub.account_email),
     status:"Needs confirmation",source_subscription_id:sub.id,created_at:nowIso()});
   v.accounts.unshift(account);
 }
 sub.account_id=account?account.id:null;
}
function mergeById(current:Dict[],fresh:Dict[]):Dict[]{
 const existing=new Map(current.map(x=>[String(x.id),x]));
 for(const x of fresh){const old=existing.get(String(x.id));existing.set(String(x.id),old?{...x,...old}:x)}
 return Array.from(existing.values());
}
let writeQueue:Promise<any>=Promise.resolve();
function mutate<T>(fn:()=>Promise<T>):Promise<T>{
 const result=writeQueue.then(fn,fn); writeQueue=result.catch(()=>undefined);return result;
}
export async function getVault():Promise<Vault>{
 const raw=await storage.getItem(LOCAL_VAULT_KEY,"");
 if(typeof raw!=="string"||!raw)return copy(EMPTY);
 try{const parsed=JSON.parse(raw);return parsed && typeof parsed==="object" ? copy(parsed):copy(EMPTY)}catch{return copy(EMPTY)}
}
async function save(v:Vault):Promise<void>{
 if(!await storage.setItem(LOCAL_VAULT_KEY,JSON.stringify(v)))throw Error("Could not save data in phone storage");
}
export async function importPrivateBundle(data:any):Promise<{added:Dict;duplicates:Dict;review:number}>{
 if(!data || data.schema!=="submind-import-v1" || !Array.isArray(data.subscriptions) ||
    !Array.isArray(data.accounts))throw Error("Not a valid SubMind private import file");
 if(data.subscriptions.length>10000||data.accounts.length>10000)throw Error("Import exceeds size limit");
 return mutate(async()=>{
  const vault=await getVault();
  const inbound:{[key:string]:Dict[]}={
   subscriptions:asArray(data.subscriptions).map(normalizeSub),
   accounts:asArray(data.accounts).map(normalizeAccount),
   watchlist:asArray(data.watchlist).map(normalizeWatch),
   promo_codes:asArray(data.promo_codes).map(normalizePromo),
   review_queue:asArray(data.review_queue).map((a,i)=>({...a,id:a.id||"review-"+normalized([a.source_row,a.provider,a.field,a.reason,i].join("|"))})),
   benefits:asArray(data.benefits).map((b,i)=>({...b,id:b.id||"benefit-import-"+i+"-"+normalized(b.provider||b.name)})),
   mail_activity:asArray(data.mail_activity).map((m,i)=>({...m,id:m.id||"activity-import-"+i+"-"+normalized(m.source_key)})),
   prompts:asArray(data.prompts).map((p,i)=>({...p,id:p.id||"prompt-import-"+i+"-"+normalized(p.title)})),
   links:asArray(data.links).map((l,i)=>({...l,id:l.id||"link-import-"+i+"-"+normalized(l.url)})),
   link_folders:asArray(data.link_folders).flatMap(folder => {
     const name = cleanFolderName(folder.name);
     return name && name.length <= 60 ? [{ id: folderKey(name), name }] : [];
   }),
   reminders:asArray(data.reminders).map((r,i)=>({...r,id:r.id||"rem-import-"+i})),
   notes:asArray(data.notes).map((n,i)=>({...n,id:n.id||"note-import-"+i,body:string(n.body)})),
   mailboxes:asArray(data.mailboxes).map((m,i)=>({...m,id:m.id||"mailbox-"+normalized(m.email)||"mailbox-"+i})),
   promo_sources:asArray(data.promo_sources).map((s,i)=>({...s,id:s.id||"source-import-"+i+"-"+normalized(s.provider)})),
   promo_findings:asArray(data.promo_findings).map((f,i)=>({...f,id:f.id||"finding-import-"+i+"-"+normalized(f.source_url)}))
  };
  const added:Dict={},duplicates:Dict={};
  for(const k of Object.keys(inbound)){
    const existing:Dict[]=(vault as any)[k]||[];const array=inbound[k];
    const logical=(x:Dict)=>{
      const id=String(x.id||"");
      const mailbox=lower(x.account_email||x.mailbox_email||x.email).trim();
      const provider=normalized(x.provider);
      if(k==="subscriptions"){
        // Do not collapse two independent subscriptions when their account
        // identity is unknown. Workbook IDs make repeated imports idempotent.
        return mailbox?[provider,normalized(x.plan||x.product),mailbox].join("|"):"id:"+id;
      }
      if(k==="accounts")return mailbox?[provider,mailbox].join("|"):"id:"+id;
      if(k==="promo_codes"){
        const code=normalized(x.code);
        return code?[provider,code,mailbox].join("|"):"id:"+id;
      }
      return "id:"+id;
    };
    const index=new Map<string,Dict>();
    for(const row of existing)index.set(logical(row),row);
    let newCount=0,mergedCount=0;
    for(const incoming of array){
      const key=logical(incoming),prior=index.get(key);
      if(prior){
        // Preserve saved user edits, confirmed status and known prices when
        // importing a workbook again; do not duplicate recurring renewals.
        const combined:Dict={...incoming,...prior,id:prior.id};
        for(const field of ["price","currency","renewal_date","trial_end","account_email","email"]){
          if((prior[field]==null||prior[field]==="")&&incoming[field]!=null&&incoming[field]!=="")combined[field]=incoming[field];
        }
        if(prior.status==="Unknown"&&incoming.status&&incoming.status!=="Unknown")combined.status=incoming.status;
        index.set(key,combined);mergedCount++;
      }else{index.set(key,incoming);newCount++;}
    }
    added[k]=newCount;duplicates[k]=mergedCount;
    (vault as any)[k]=Array.from(index.values());
  }
  if(data.settings&&typeof data.settings==="object"&&!Array.isArray(data.settings)){
    for(const k of ["currency","ai_enabled","keep_screenshots","price_monitoring","auto_add_threshold"]){
      if(Object.prototype.hasOwnProperty.call(data.settings,k))vault.settings[k]=data.settings[k];
    }
  }
  vault.imported_at=new Date().toISOString();await save(vault);
  return {added,duplicates,review:vault.review_queue.length};
 });
}
function isoDay(d:any):number|null{
 if(typeof d!=="string"||!/^20\d{2}-\d\d-\d\d/.test(d))return null;
 const v=Date.parse(d.slice(0,10)+"T00:00:00Z");
 return Number.isFinite(v)?v:null;
}
function futureDays(d:any):number|null{const t=isoDay(d);if(t===null)return null;
 const now=new Date();const today=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
 return Math.round((t-today)/86400000)}
function dueDate(s:Dict):string|null{
 if(s.status==="Cancelled"||s.auto_renew===false)return s.access_end||s.trial_end||null;
 return s.status==="Trial"?(s.trial_end||s.renewal_date||s.access_end||null):(s.renewal_date||s.access_end||s.expiry_date||null);
}
function charge(s:Dict):number|null{
 if(!["Active","Trial"].includes(s.status)||s.auto_renew===false||s.review_required===true)return null;
 if(s.status==="Trial"&&s.trial_paid!==true)return null;
 if(s.source==="gmail"&&s.auto_detected===true&&s.payment_confirmed!==true)return null;
 if(s.price===null||s.price===undefined||!Number.isFinite(Number(s.price)))return null;
 const cost=Number(s.price);if(cost<0)return null;
 switch(String(s.billing_cycle||"").toLowerCase()){
  case "monthly":return cost;case "yearly":return cost/12;case "weekly":return cost*52/12;case "daily":return cost*365/12;default:return null;
 }
}
export function localInsights(v:Vault):Dict{
 const subs=v.subscriptions;const active=subs.filter(s=>["Active","Trial"].includes(s.status));
 const monthly:Record<string,number>={};const cats:Record<string,number>={};const catNames:Record<string,string[]>={};
 const upcoming:Dict[]=[];const trials:Dict[]=[];
 for(const s of active){
  const cost=charge(s);const cur=String(s.currency||"").toUpperCase();
  if(cost!==null&&cur){monthly[cur]=(monthly[cur]||0)+cost;const c=String(s.category||"Other");
   const name=cur+" / "+c;cats[name]=(cats[name]||0)+cost;(catNames[name]??=[]).push(s.provider);}
  const delta=futureDays(dueDate(s));
  if(delta!==null&&delta>=0&&delta<=30){
   const event={id:s.id,provider:s.provider,date:dueDate(s),price:s.price,currency:s.currency,account_email:s.account_email};
   if(s.status==="Trial")trials.push(event);
   else upcoming.push(event);
  }
 }
 upcoming.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 trials.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 const cur=v.settings.currency||"AED";const current=Math.round((monthly[cur]||0)*100)/100;
 return {currency:cur,monthly_by_currency:Object.fromEntries(Object.entries(monthly).map(([k,n])=>[k,Math.round(n*100)/100])),
  monthly_spend:current,yearly_spend:Math.round(current*12*100)/100,
  active_count:active.length,total_count:subs.length,renewals_30d:upcoming,trials_ending:trials,
  category_breakdown:Object.entries(cats).map(([category,amount])=>({category,amount:Math.round(amount*100)/100})).sort((a,b)=>b.amount-a.amount),
  top_category:Object.entries(cats).sort((a,b)=>b[1]-a[1])[0]?.[0]||null,
  overlaps:Object.entries(catNames).filter(([,names])=>names.length>1).map(([category,providers])=>({category,providers})),
  price_increases:[],watchlist_count:v.watchlist.filter(x=>!["Subscribed","Moved to plans"].includes(String(x.status))).length,
  spend_is_partial:Object.keys(monthly).some(k=>k!==cur)};
}
function jsonBody(opts?:RequestInit):Dict{try{return JSON.parse(String(opts?.body||"{}"))}catch{return {}}}
const nowIso=()=>new Date().toISOString();
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2);
function notFound():never{throw Error("404: Record not found")}
export async function localRequest<T>(path:string,opts?:RequestInit):Promise<T>{
 const method=String(opts?.method||"GET").toUpperCase();const [route,qs]=path.split("?");
 const params=new URLSearchParams(qs||"");const data=jsonBody(opts);
 if(method!=="GET")return mutate(async()=>{const v=await getVault();let result:any=null;
   const collection=(name:keyof Vault)=>((v[name] as Dict[])||[]);
   if(route==="/notes"&&method==="POST"){
      const body=string(data.body).slice(0,5000);
      if(!body)throw Error("Write a note before saving.");
      const title=(string(data.title)||body.split("\n")[0]).slice(0,100);
      const note={id:"note-"+uid(),title,body,created_at:nowIso(),updated_at:nowIso()};
      v.notes.unshift(note);result=note;
   }else if(route.startsWith("/notes/")&&method==="PATCH"){
      const id=route.split("/")[2],note=v.notes.find(n=>n.id===id);if(!note)notFound();
      const body=string(data.body).slice(0,5000);
      if(!body)throw Error("A note cannot be empty.");
      Object.assign(note,{body,title:(string(data.title)||body.split("\n")[0]).slice(0,100),updated_at:nowIso()});
      result=note;
   }else if(route.startsWith("/notes/")&&method==="DELETE"){
      const id=route.split("/")[2];
      if(!v.notes.some(n=>n.id===id))notFound();
      v.notes=v.notes.filter(n=>n.id!==id);result={ok:true};
   }else if(route==="/subscriptions/check-duplicate"&&method==="POST"){
      const email=string(data.account_email).toLowerCase();
      const existing=email?v.subscriptions.find(x=>normalized(x.provider)===normalized(data.provider)
        &&normalized(x.plan)===normalized(data.plan)&&string(x.account_email).toLowerCase()===email):undefined;
      result={duplicate:Boolean(existing),existing_id:existing?.id||null,subscription:existing||null};
   }else if(route==="/subscriptions"&&method==="POST"){
      const rec=normalizeSub({...data,id:"sub-"+uid(),created_at:nowIso()});
      if(v.subscriptions.some(x=>normalized(x.provider)===normalized(rec.provider)
       &&normalized(x.plan)===normalized(rec.plan)&&string(x.account_email)&&string(x.account_email)===string(rec.account_email)))
       throw Error("409: That plan already exists for the same sign-in email");
      connectAccount(v,rec,Boolean(rec.account_email));
      v.subscriptions.unshift(rec);result=rec;
   }else if(route.startsWith("/subscriptions/")&&method==="PATCH"){
      const id=route.split("/")[2];const x=v.subscriptions.find(a=>a.id===id);if(!x)notFound();
      const previousStatus=String(x.status||"");
      if(data.status&&!["Active","Trial","Paused","Cancelled","Expired","Unknown"].includes(String(data.status)))
        throw Error("Unsupported subscription status.");
      const next=normalizeSub({...x,...data});
      if("account_email" in data||"provider" in data||"account_id" in data)
        connectAccount(v,next,Boolean(next.account_email));
      if(["Cancelled","Expired"].includes(next.status)){
        next.auto_renew=false;
        if(next.status==="Cancelled"&&previousStatus!=="Cancelled")
          next.cancellation_date=string(data.cancellation_date)||nowIso().slice(0,10);
        if(next.status==="Expired"&&previousStatus!=="Expired")next.ended_at=nowIso();
        for(const reminder of v.reminders){
          if(string(reminder.ref_id)===id&&string(reminder.ref_type)==="subscription"&&
            ["renewal","trial_ending","subscription"].includes(string(reminder.kind))){
            reminder.completed=true;reminder.completed_reason="subscription_inactive";
          }
        }
        connectAccount(v,next,true);
      }else if(["Cancelled","Expired"].includes(previousStatus)){
        next.cancellation_date=null;next.ended_at=null;
      }
      if(!["Cancelled","Expired"].includes(next.status)&&
         (previousStatus!==next.status||"renewal_date" in data||"trial_end" in data||"auto_renew" in data)){
        for(const reminder of v.reminders){
          if(string(reminder.ref_id)===id&&string(reminder.ref_type)==="subscription"&&
            ["renewal","trial_ending","subscription"].includes(string(reminder.kind))&&!reminder.completed){
            reminder.completed=true;reminder.completed_reason="renewal_updated";
          }
        }
        const due=next.status==="Trial"?(next.trial_end||next.renewal_date):next.renewal_date;
        if(next.auto_renew===true&&["Active","Trial"].includes(next.status)&&futureDays(due)!==null&&futureDays(due)!>=0){
          const reminderDate=new Date(String(due).slice(0,10)+"T12:00:00");
          const notice=Math.max(1,Math.min(30,Number(v.settings.cancel_notice_days)||3));
          reminderDate.setDate(reminderDate.getDate()-notice);
          const remindDay=[reminderDate.getFullYear(),String(reminderDate.getMonth()+1).padStart(2,"0"),String(reminderDate.getDate()).padStart(2,"0")].join("-");
          v.reminders.unshift({id:"rem-"+uid(),ref_type:"subscription",ref_id:id,
            kind:next.status==="Trial"?"trial_ending":"renewal",completed:false,
            title:(next.status==="Trial"?"Trial ending: ":"Review renewal: ")+String(next.provider),
            due_date:remindDay,created_at:nowIso()});
        }
      }
      Object.assign(x,next,{updated_at:nowIso()});result=x;
   }else if(route.startsWith("/subscriptions/")&&method==="DELETE"){
      const id=route.split("/")[2];v.subscriptions=v.subscriptions.filter(x=>x.id!==id);result={ok:true};
   }else if(route==="/accounts"&&method==="POST"){
      const rec=normalizeAccount({...data,id:"acct-"+uid()});
      if(!rec.provider||rec.provider==="Unknown")throw Error("Account provider is required");
      if(v.accounts.some(a=>normalized(a.provider)===normalized(rec.provider)&&
        string(a.email).toLowerCase()===string(rec.email).toLowerCase()&&
        (!!rec.email||(Boolean(rec.source_subscription_id)&&
          String(a.source_subscription_id||"")===String(rec.source_subscription_id)))))
        throw Error("409: This provider account is already saved");
      v.accounts.unshift(rec);
      if(rec.email)for(const sub of v.subscriptions)
        if(!sub.account_id&&normalized(sub.provider)===normalized(rec.provider)&&
          string(sub.account_email).toLowerCase()===string(rec.email).toLowerCase())
          sub.account_id=rec.id;
      result=rec;
   }else if(route.startsWith("/accounts/")&&method==="PATCH"){
      const id=route.split("/")[2];const x=v.accounts.find(a=>a.id===id);if(!x)notFound();
      const oldProvider=normalized(x.provider),oldEmail=string(x.email).toLowerCase();
      const provider=string(data.provider||x.provider);
      const email=("email" in data?string(data.email):string(x.email)).toLowerCase();
      if(!provider)throw Error("Account provider is required.");
      if(v.accounts.some(a=>a.id!==x.id&&normalized(a.provider)===normalized(provider)&&
        string(a.email).toLowerCase()===email))
        throw Error("409: Another account already uses that provider and sign-in email.");
      Object.assign(x,data,{provider,email,updated_at:nowIso()});
      for(const sub of v.subscriptions){
        if(string(sub.account_id)===String(x.id)||(!sub.account_id&&oldEmail&&
          normalized(sub.provider)===oldProvider&&string(sub.account_email).toLowerCase()===oldEmail)){
          sub.account_id=x.id;sub.provider=provider;sub.account_email=email;
          sub.updated_at=nowIso();
        }
      }
      result=x;
   }else if(route.startsWith("/accounts/")&&method==="DELETE"){
      const id=route.split("/")[2];
      for(const sub of v.subscriptions)if(String(sub.account_id)===id)sub.account_id=null;
      v.accounts=v.accounts.filter(a=>a.id!==id);result={ok:true};
   }else if(route.startsWith("/subscriptions/")&&route.endsWith("/payment")&&method==="POST"){
      const id=route.split("/")[2],record=v.subscriptions.find(x=>x.id===id);
      if(!record)notFound();
      const amount=data.amount===undefined||data.amount===null?null:Number(data.amount);
      const date=string(data.date),currency=string(data.currency||record.currency);
      if(amount===null||!Number.isFinite(amount)||amount<0||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!currency)
        throw Error("Confirm an amount, currency and date before recording a payment.");
      record.payments=Array.isArray(record.payments)?record.payments:[];
      const prior=record.payments.find((p:Dict)=>p.amount===amount&&p.date===date&&p.currency===currency);
      if(prior){result={duplicate:true,payment:prior};}
      else{const payment={id:"pay-"+uid(),amount,date,currency,source:"manual-confirmed",created_at:nowIso()};
        record.payments.unshift(payment);result={duplicate:false,payment};}
   }else if(route==="/reminders"&&method==="POST"){
      const rec={...data,id:"rem-"+uid(),completed:false,created_at:nowIso()};v.reminders.unshift(rec);result=rec;
   }else if(route.startsWith("/reminders/")){
      const id=route.split("/")[2];const x=v.reminders.find(a=>a.id===id);
      if(method==="DELETE"){v.reminders=v.reminders.filter(a=>a.id!==id);result={ok:true}}
      else {if(!x)notFound();Object.assign(x,data);result=x;}
   }else if(route==="/watchlist"&&method==="POST"){
      const rec=normalizeWatch({...data,id:"watch-"+uid()});v.watchlist.unshift(rec);result=rec;
   }else if(route.startsWith("/watchlist/")&&route.endsWith("/convert")&&method==="POST"){
      const id=route.split("/")[2];const plan=v.watchlist.find(x=>x.id===id);
      if(!plan)notFound();
      const linked=v.subscriptions.find(s=>String(s.source_watchlist_id)===id||
        (string(plan.subscription_id)&&String(s.id)===String(plan.subscription_id)));
      const email=string(plan.account_email).toLowerCase();
      const same=v.subscriptions.find(s=>email&&normalized(s.provider)===normalized(plan.provider)&&
        normalized(s.plan)===normalized(plan.plan)&&string(s.account_email).toLowerCase()===email);
      const existing=linked||same;
      if(existing){
        plan.status="Moved to plans";plan.subscription_id=existing.id;
        result={duplicate:true,subscription_id:existing.id,subscription:existing};
      }else{
        const sub=normalizeSub({...plan,id:"sub-"+uid(),status:"Unknown",review_required:true,
          source:"watchlist",source_watchlist_id:id,created_at:nowIso(),
          account_email:email,billing_cycle:plan.billing_cycle||"unknown"});
        connectAccount(v,sub,Boolean(email));
        v.subscriptions.unshift(sub);
        plan.status="Moved to plans";plan.subscription_id=sub.id;
        result={duplicate:false,subscription_id:sub.id,subscription:sub};
      }
   }else if(route.startsWith("/watchlist/")&&method==="DELETE"){
      v.watchlist=v.watchlist.filter(a=>a.id!==route.split("/")[2]);result={ok:true};
   }else if(route==="/deals/codes"&&method==="POST"){
      const rec=normalizePromo({created_at:nowIso(),...data,id:"promo-"+uid()});
      const existing=v.promo_codes.find(a=>normalized(a.provider)===normalized(rec.provider)
       &&normalized(a.code)===normalized(rec.code)&&string(a.account_email)===string(rec.account_email));
      if(existing)return {duplicate:true,item:existing} as T;
      v.promo_codes.unshift(rec);result={duplicate:false,item:rec};
   }else if(route==="/prompts"&&method==="POST"){
      const title=string(data.title);const body=string(data.text);
      if(!title||!body)throw Error("Prompt title and text are required");
      const rec={id:"prompt-"+uid(),title,text:body,category:inferCategory(title+" "+body),tags:inferTags(title+" "+body,Array.isArray(data.tags)?data.tags.filter((x:any)=>typeof x==="string").map((x:string)=>x.trim()):[]),related_ids:[],created_at:nowIso(),...data};
      v.prompts.unshift(rec);result=rec;
   }else if(route.startsWith("/prompts/")&&method==="PATCH"){
      const rec=v.prompts.find(x=>x.id===route.split("/")[2]);if(!rec)notFound();
      Object.assign(rec,data,{updated_at:nowIso()});result=rec;
   }else if(route.startsWith("/prompts/")&&method==="DELETE"){
      v.prompts=v.prompts.filter(x=>x.id!==route.split("/")[2]);result={ok:true};
   }else if(route==="/mail/smart-sync"&&method==="POST"){
      const mailbox=string(data.mailbox).toLowerCase();
      const candidates=asArray(data.records);
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mailbox)||candidates.length>400)
        throw Error("Invalid mailbox or too many email findings");
      const summary={added:0,updated:0,duplicate:0,review:0,ignored:0};
      const now=nowIso();
      for(const item of candidates){
        const decision=applyMailCandidate(v,item as MailCandidate,mailbox,now,uid);
        summary[decision.decision]++;
      }
      const current=v.mailboxes.find(x=>string(x.email).toLowerCase()===mailbox);
      if(current){
        current.last_synced_at=now;
        current.last_scan_count=Number(data.messages_scanned)||candidates.length;
        current.last_scan_days=Number(data.days)||7;
        current.last_scan_limited=data.limited===true;
      }else v.mailboxes.push({
        id:"mailbox-"+normalized(mailbox),email:mailbox,last_synced_at:now,
        last_scan_count:Number(data.messages_scanned)||candidates.length,
        last_scan_days:Number(data.days)||7,last_scan_limited:data.limited===true
      });
      result={...summary,mailbox,review_pending:v.review_queue.filter(x=>x.status==="needs_review").length};
   }else if(route==="/mail/auto-sync"&&method==="POST"){
      const mailbox=string(data.mailbox).toLowerCase();
      const rows=asArray(data.records);
      if(!mailbox.includes("@")||rows.length>300)throw Error("Invalid mailbox or oversized scan");
      let accountsAdded=0,subscriptionsAdded=0,promosAdded=0,updated=0,ignored=0;
      const previouslySeen=new Set(v.mail_activity.filter(x=>x.action==="auto_sync").map(x=>string(x.source_key)));
      const supportedDate=(x:any)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)?x:null;
      for(const incoming of rows){
        const source_key=mailbox+":"+string(incoming.message_id)+":"+string(incoming.type);
        const info=incoming.extraction||{};
        const provider=string(info.provider);
        if(!string(incoming.message_id)||!["subscription","account","promo"].includes(incoming.type)
          ||Number(incoming.classifier_version)!==CLASSIFIER_VERSION
          ||Number(incoming.confidence)<MIN_CONFIDENCE
          ||!Array.isArray(incoming.evidence)||!incoming.evidence.length
          ||!provider||normalized(provider)==="unknown"){ignored++;continue;}
        if(previouslySeen.has(source_key)){ignored++;continue;}
        const email=mailbox;
        let saved=false;
        if(incoming.type==="account"){
          const existing=v.accounts.find(a=>normalized(a.provider)===normalized(provider)&&string(a.email)===email);
          if(!existing){
            v.accounts.unshift(normalizeAccount({
              id:"acct-"+uid(),provider,email,status:"Created",source:"gmail",source_key,
              discovered_at:nowIso(),confidence:Number(incoming.confidence)
            }));
            accountsAdded++;saved=true;
          }else saved=true;
        }else if(incoming.type==="subscription"){
          // Never silently declare "Active" solely because an email mentions a receipt.
          const name=string(info.plan),prior=v.subscriptions.find(x=>
            normalized(x.provider)===normalized(provider)&&string(x.account_email)===email&&
            (normalized(x.plan)===normalized(name)||!string(x.plan)||!name));
          const trialEnd=supportedDate(info.trial_end),renewal=supportedDate(info.renewal_date);
          if(prior){
            if(!prior.plan&&name)prior.plan=name;
            if(renewal&&(!prior.renewal_date||String(renewal)>String(prior.renewal_date)))prior.renewal_date=renewal;
            if(trialEnd&&(!prior.trial_end||String(trialEnd)>String(prior.trial_end)))prior.trial_end=trialEnd;
            if(prior.price==null&&info.price!=null&&Number.isFinite(Number(info.price)))prior.price=Number(info.price);
            if((!prior.currency||prior.currency==="AED")&&string(info.currency))prior.currency=string(info.currency);
            if((!prior.billing_cycle||prior.billing_cycle==="unknown")&&string(info.billing_cycle))prior.billing_cycle=string(info.billing_cycle);
            prior.last_detected_at=nowIso();
            updated++;saved=true;
          }else{
            const sub=normalizeSub({
              ...info,id:"sub-"+uid(),provider,account_email:email,source:"gmail",
              source_key,created_at:nowIso(),
              status:trialEnd?"Trial":"Unknown",
              confidence:Number(incoming.confidence),
              renewal_date:renewal,trial_end:trialEnd,
              review_required:false,auto_detected:true,
              currency:string(info.currency)||"AED"
            });
            v.subscriptions.unshift(sub);subscriptionsAdded++;saved=true;
          }
          if(!v.accounts.some(a=>normalized(a.provider)===normalized(provider)&&string(a.email)===email)){
            v.accounts.unshift(normalizeAccount({id:"acct-"+uid(),provider,email,status:"Discovered",
              source:"gmail",created_at:nowIso()}));
            accountsAdded++;
          }
        }else if(incoming.type==="promo"){
          const code=string(info.code).toUpperCase();
          const expiry=supportedDate(info.expiry_date);
          if(code){
            const existing=v.promo_codes.find(x=>normalized(x.provider)===normalized(provider)&&
              normalized(x.code)===normalized(code)&&string(x.account_email)===email);
            if(existing){
              if(expiry)existing.expiry_date=expiry;
              existing.last_seen_at=nowIso();updated++;
            }else{
              v.promo_codes.unshift(normalizePromo({
                id:"promo-"+uid(),provider,code,discount_text:string(info.discount_text).slice(0,230),
                expiry_date:expiry,account_email:email,source:"gmail",source_key,
                verified:false,created_at:nowIso(),auto_detected:true
              }));
              promosAdded++;
            }
            saved=true;
          }else{
            // Offers without a redemption code belong to findings, not fake promo codes.
            const title=string(info.discount_text)||"Offer from "+provider;
            const existing=v.promo_findings.find(x=>normalized(x.provider)===normalized(provider)&&
              string(x.account_email)===email&&normalized(x.title)===normalized(title));
            if(!existing){
              v.promo_findings.unshift({id:"finding-"+uid(),provider,title,
                description:"Detected from a Gmail promotional message",account_email:email,
                source:"gmail",source_key,expiry_date:expiry,verified:false,
                status:"unverified",created_at:nowIso(),auto_detected:true});
              promosAdded++;
            }else updated++;
            saved=true;
          }
        }
        if(saved){
          previouslySeen.add(source_key);
          v.mail_activity.unshift({id:"sync-"+uid(),source_key,action:"auto_sync",
            provider,type:incoming.type,mailbox_email:email,recorded_at:nowIso()});
        }else ignored++;
      }
      const mailboxRecord=v.mailboxes.find(x=>x.email===mailbox);
      if(mailboxRecord){mailboxRecord.last_synced_at=nowIso();mailboxRecord.last_scan_count=rows.length;}
      else v.mailboxes.push({id:"mailbox-"+normalized(mailbox),email:mailbox,
        last_synced_at:nowIso(),last_scan_count:rows.length});
      result={accountsAdded,subscriptionsAdded,promosAdded,updated,ignored,mailbox};
   }else if(route==="/mail/ingest"&&method==="POST"){
      const mailbox=string(data.mailbox).toLowerCase();const rows=asArray(data.records);
      if(!mailbox||rows.length>250)throw Error("Invalid mailbox or too many records");
      const seen=new Set([...v.review_queue,...v.mail_activity].map(x=>string(x.source_key)));
      let added=0,filtered=0,duplicates=0;
      for(const incoming of rows){
        const source_key=mailbox+":"+string(incoming.message_id)+":"+string(incoming.type);
        const provider=string(incoming.extraction?.provider);
        const confidence=Number(incoming.confidence)||0;
        const supported=Array.isArray(incoming.evidence)&&incoming.evidence.length>0;
        if(!incoming.message_id||!["subscription","account","promo"].includes(incoming.type)
           ||!provider||normalized(provider)==="unknown"||confidence<MIN_CONFIDENCE||!supported){filtered++;continue;}
        if(seen.has(source_key)){duplicates++;continue;}
        // The local ingestion endpoint rejects old broad-parser candidates as well.
        if(Number(incoming.classifier_version)!==CLASSIFIER_VERSION){filtered++;continue;}
        const record={...incoming,id:"mail-"+uid(),source_key,mailbox_email:mailbox,
          status:"needs_review",created_at:nowIso(),review_required:true,
          confidence:Math.min(1,Math.max(0,Number(incoming.confidence)||0))};
        v.review_queue.unshift(record);seen.add(source_key);added++;
      }
      const old=v.mailboxes.find(x=>x.email===mailbox);
      if(old){old.last_synced_at=nowIso();old.last_scan_count=rows.length;}
      else v.mailboxes.push({id:"mailbox-"+normalized(mailbox),email:mailbox,last_synced_at:nowIso(),last_scan_count:rows.length});
      result={added,duplicates,filtered,mailbox,review_pending:v.review_queue.filter(x=>x.status==="needs_review").length};
   }else if(route==="/mail/cleanup-legacy"&&method==="POST"){
      const before=v.review_queue.length;
      v.review_queue=v.review_queue.filter(x=>x.status!=="needs_review"||x.source!=="gmail"&&
        !(string(x.source_key).includes(":")&&string(x.id).startsWith("mail-"))
        ||(Number(x.classifier_version)===CLASSIFIER_VERSION&&Number(x.confidence)>=MIN_CONFIDENCE));
      result={removed:before-v.review_queue.length,preserved: v.review_queue.length};
   }else if(route.startsWith("/inbox/")&&method==="POST"&&route.endsWith("/reanalyze")){
      const id=route.split("/")[2],entry=v.review_queue.find(x=>x.id===id&&!x.deleted_at);
      if(!entry)notFound();
      if(!string(entry.raw_text))throw Error("The original text is unavailable for reanalysis.");
      const candidate=classifyMail({id:"manual-recheck",subject:string(entry.source_subject||""),
        from:string(entry.source_from||""),date:string(entry.created_at)||nowIso(),
        snippet:string(entry.raw_text).slice(0,250),body:string(entry.raw_text),labels:[]},
        string(entry.source_to||entry.extraction?.account_email))[0];
      if(!candidate)throw Error("No high-confidence subscription, account or promotion signal. Keep this in review.");
      entry.extraction={...entry.extraction,...candidate.extraction};
      entry.confidence=candidate.confidence;
      entry.doubts=["Rechecked against the saved text; review before adding."];
      result=entry;
   }else if(route.startsWith("/inbox/")&&method==="DELETE"){
      const id=route.split("/")[2];
      const entry=v.review_queue.find(x=>String(x.id)===id);
      if(!entry)notFound();
      // Clearing an inbox item never deletes a linked subscription/account/
      // watchlist plan or saved link. Keep mail ingestion source keys to prevent
      // a previously dismissed Gmail event being immediately re-imported.
      entry.deleted_at=nowIso();
      entry.reviewed_at=entry.reviewed_at||nowIso();
      v.mail_activity.unshift({id:"activity-"+uid(),
        source_key:string(entry.source_key||id),action:"removed_from_inbox",
        record_id:null,recorded_at:nowIso()});
      result={ok:true,removed:true};
   }else if(route.startsWith("/inbox/")&&method==="POST"&&route.endsWith("/action")){
      const id=route.split("/")[2],entry=v.review_queue.find(x=>x.id===id&&!x.deleted_at);
      if(!entry)notFound();
      if(string(entry.status)==="ignored"&&["ignore","dismiss"].includes(string(data.action))){
        result={ok:true,status:"ignored",already_handled:true};
        await save(v);return result as T;
      }
      if(!["needs_review","pending","needs_confirmation","duplicate"].includes(string(entry.status)))
         throw Error("This finding was already processed. Use Remove to clear it from Inbox; saved records are kept.");
      const action=string(data.action),ex={...(entry.extraction||{}),...(data.edits||{})};
      const provider=string(ex.provider),email=string(ex.account_email||entry.mailbox_email||entry.source_to).toLowerCase();
      let recordId:string|undefined;
      if(action==="ignore"||action==="dismiss"){
        entry.status="ignored";
      }else if(action==="account"){
        if(!provider)throw Error("Enter a provider before saving the account.");
        const prior=v.accounts.find(x=>normalized(x.provider)===normalized(provider)&&lower(x.email)===email);
        if(prior){recordId=prior.id;entry.status="merged";}
        else{const record=normalizeAccount({id:"acct-"+uid(),provider,email,source:"manual-review",
          created_at:nowIso(),status:"Needs confirmation",notes:string(ex.summary)});
          v.accounts.unshift(record);recordId=record.id;entry.status="added";}
      }else if(action==="plan"){
        if(!provider)throw Error("Enter a provider before adding the plan.");
        const plan=string(ex.plan);
        const prior=v.watchlist.find(x=>normalized(x.provider)===normalized(provider)&&
          normalized(x.plan)===normalized(plan)&&lower(x.account_email)===email);
        if(prior){recordId=prior.id;entry.status="merged";}
        else{const record=normalizeWatch({id:"watch-"+uid(),provider,plan,
          account_email:email,price:ex.price===""?null:ex.price??null,
          currency:string(ex.currency)||"AED",billing_cycle:string(ex.billing_cycle)||"unknown",
          expiry_date:string(ex.offer_expiry)||null,source:"manual-review",
          created_at:nowIso(),status:"Watching",reviewed:true});
          v.watchlist.unshift(record);recordId=record.id;entry.status="added";}
      }else if(action==="link"){
        const match=string(ex.url||entry.raw_text).match(/https?:\/\/[^\s<>"']+/i);
        if(!match)throw Error("No URL in this finding. Add a URL before saving as a link.");
        const classified=classifyLink(match[0],"","email");
        const old=v.links.find(x=>x.canonical_url===classified.canonical_url);
        if(old){recordId=old.id;entry.status="merged";}
        else{const record={...classified,id:"link-"+uid(),source:"review",created_at:nowIso()};
          v.links.unshift(record);recordId=record.id;entry.status="added";}
      }else if(action==="merge"){
        const dest=string(data.merge_into);
        if(!dest)throw Error("Select an existing matching record before merging.");
        const prior=[...v.subscriptions,...v.accounts,...v.watchlist,...v.links].find(x=>x.id===dest);
        if(!prior)throw Error("Merge target was not found.");
        if(provider&&prior.provider&&normalized(provider)!==normalized(prior.provider))
          throw Error("Provider mismatch. Do not merge different services.");
        recordId=dest;entry.status="merged";
      }else if(action==="approve"){
        if(!entry.message_id||!entry.mailbox_email)throw Error("Manual findings require Add as account, Add as plan or Ignore.");
        const approved={...entry,extraction:ex,confidence:1,classifier_version:CLASSIFIER_VERSION};
        const outcome=applyMailCandidate(v,approved as MailCandidate,string(entry.mailbox_email),nowIso(),uid,true);
        if(outcome.decision==="ignored")throw Error("Could not reconcile this Gmail finding.");
        recordId=outcome.record_id;entry.status="added";
      }else throw Error("Unsupported review action.");
      entry.extraction=ex;entry.reviewed_at=nowIso();
      v.mail_activity.unshift({id:"activity-"+uid(),source_key:string(entry.source_key||id),
        action,record_id:recordId||null,recorded_at:nowIso()});
      result={ok:true,status:entry.status,record_id:recordId||null};
   }else if(route==="/promo/sources"&&method==="POST"){
      const provider=string(data.provider).slice(0,100);
      const keywords=string(data.keywords).slice(0,150);
      if(!provider)throw Error("Enter the source or provider to monitor");
      const existing=v.promo_sources.find(x=>normalized(x.provider)===normalized(provider)&&normalized(x.keywords)===normalized(keywords));
      if(existing)result=existing;
      else{const rec={id:"src-"+uid(),provider,keywords,source_url:string(data.source_url).slice(0,400),
       enabled:true,created_at:nowIso(),last_checked_at:null};v.promo_sources.unshift(rec);result=rec;}
   }else if(route.startsWith("/promo/sources/")&&method==="PATCH"){
      const item=v.promo_sources.find(x=>x.id===route.split("/")[3]);if(!item)notFound();
      Object.assign(item,data,{updated_at:nowIso()});result=item;
   }else if(route.startsWith("/promo/sources/")&&method==="DELETE"){
      v.promo_sources=v.promo_sources.filter(x=>x.id!==route.split("/")[3]);result={ok:true};
   }else if(route==="/promo/findings"&&method==="POST"){
      const url=canonicalUrl(string(data.source_url));
      const existing=v.promo_findings.find(x=>x.source_url===url);
      if(existing){Object.assign(existing,{last_seen_at:nowIso(),...data,source_url:url});result={duplicate:true,item:existing};}
      else{const rec={...data,id:"finding-"+uid(),source_url:url,verified:false,
        status:"unverified",created_at:nowIso(),last_seen_at:nowIso(),
        tags:inferTags([data.title,data.provider,data.description].join(" "),["deals"])};v.promo_findings.unshift(rec);
        result={duplicate:false,item:rec};}
   }else if(route.startsWith("/promo/findings/")&&method==="DELETE"){
      v.promo_findings=v.promo_findings.filter(x=>x.id!==route.split("/")[3]);result={ok:true};
   }else if(route==="/smart/tasks"&&method==="POST"){
      const sourceKey=string(data.source_key)||"manual:"+uid();
      const existing=v.smart_tasks.find(x=>x.source_key===sourceKey);
      if(existing)result=existing;
      else{const rec={id:"task-"+uid(),source_key:sourceKey,title:string(data.title).slice(0,180),
        description:string(data.description).slice(0,1200),kind:string(data.kind)||"manual",
        source_id:string(data.source_id),source_type:string(data.source_type)||"manual",
        due_date:data.due_date||null,status:"open",created_at:nowIso()};
        if(!rec.title)throw Error("Task title required");
        v.smart_tasks.unshift(rec);result=rec;}
   }else if(route.startsWith("/smart/tasks/")&&method==="PATCH"){
      const item=v.smart_tasks.find(x=>x.id===route.split("/")[3]);if(!item)notFound();
      if(!["open","done","dismissed"].includes(string(data.status)))throw Error("Invalid task status");
      Object.assign(item,{status:data.status,updated_at:nowIso()});result=item;
   }else if(route.startsWith("/smart/links/")&&route.endsWith("/watch")&&method==="POST"){
      const id=route.split("/")[3],link=v.links.find(x=>x.id===id);
      if(!link||link.kind!=="github")throw Error("Select a saved public GitHub repository.");
      link.repo_watch_enabled=data.enabled===true;
      result=link;
   }else if(route==="/settings"&&method==="PATCH"){
      v.settings={...v.settings,...data};result=v.settings;
   }else if(route==="/link-folders"&&method==="POST"){
      const name = cleanFolderName(data.name);
      if (!name || name.length > 60) throw Error("Enter a folder name of up to 60 characters.");
      const id = folderKey(name);
      if (v.link_folders.some(folder => folder.id === id) || v.links.some(link => folderKey(linkFolder(link)) === id)) {
        throw Error("A folder with that name already exists.");
      }
      result = { id, name };
      v.link_folders.push(result);
   }else if(route==="/links"&&method==="POST"){
      const classified=classifyLink(String(data.url||""),String(data.note||""),String(data.source||"share"));
      const existing=v.links.find(l=>l.canonical_url===classified.canonical_url);
      if(existing)result=existing;else{const rec={...classified,...data,id:"link-"+uid(),created_at:nowIso()};v.links.unshift(rec);result=rec}
   }else if(route==="/inbox/ingest-extraction"&&method==="POST"){
      const source=string(data.source)||"screenshot",raw=data.extraction;
      if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("No structured extraction returned.");
      const allowed=["provider","product","plan","price","currency","billing_cycle","renewal_date",
        "trial_end","offer_expiry","account_email","cancel_url","content_type","summary","category"];
      const extracted:Dict={};
      for(const field of allowed)if(Object.prototype.hasOwnProperty.call(raw,field))extracted[field]=raw[field];
      if(!string(extracted.provider)&&!string(extracted.product))throw Error("Provider could not be identified. Use manual review instead.");
      const entry={id:"inbox-"+uid(),source,created_at:nowIso(),status:"needs_review",
        extraction:extracted,confidence:0.65,doubts:["AI extracted this from an image. Confirm against the original screenshot before saving."]};
      v.review_queue.unshift(entry);result=entry;
   }else if(route==="/ingest/text"&&method==="POST"){
      const raw=string(data.text).slice(0,12000);
      if(!raw)throw Error("Enter text to save.");
      if(/\b(?:otp|verification code|one.time code|recovery phrase|private key|password)\b/i.test(raw))
        throw Error("Remove credentials and verification codes before saving.");
      const entry={id:"inbox-"+uid(),source:string(data.source)||"manual",raw_text:raw,
        source_subject:"Manual note",status:"needs_review",confidence:0,created_at:nowIso(),
        extraction:{provider:"",summary:raw.slice(0,400),content_type:"note"},
        doubts:["Manual note; no subscription has been inferred."]};
      v.review_queue.unshift(entry);result=entry;
   }else if(route==="/ingest/email"&&method==="POST"){
      const raw=string(data.body).slice(0,16000);
      if(!raw)throw Error("Paste email text before processing.");
      if(/\b(?:one.time code|verification code|security code|recovery phrase|private key|password reset|your otp)\b/i.test(raw))
        throw Error("Security or verification email rejected.");
      const header=(name:string)=>raw.match(new RegExp("^"+name+":\\s*(.+)$","im"))?.[1]?.trim()||"";
      const sender=string(data.sender)||header("From"),subject=string(data.subject)||header("Subject")||"Pasted email",to=string(data.to)||header("To");
      const candidate=classifyMail({id:"pasted-"+uid(),subject,from:sender,date:nowIso(),
        snippet:raw.slice(0,400),body:raw,labels:[]},to)[0];
      const extracted=candidate?.extraction||{};
      const entry={id:"inbox-"+uid(),source:"pasted-email",raw_text:raw,source_subject:subject,
        source_from:sender,source_to:to,created_at:nowIso(),status:"needs_review",
        extraction:{...extracted,account_email:extracted.account_email||to||"",summary:raw.slice(0,400)},
        confidence:candidate?.confidence||0,
        doubts:["Pasted email requires review before creating a plan."]};
      v.review_queue.unshift(entry);result=entry;
   }else if(route==="/ingest/link"&&method==="POST"){
      const classified=classifyLink(String(data.url||""),String(data.text||""),String(data.source||"share"));
      const existing=v.links.find(l=>l.canonical_url===classified.canonical_url);
      let target:Dict;
      if(existing){target=existing;result={link_id:existing.id,duplicate:true,link:existing};}
      else{const rec={...classified,id:"link-"+uid(),created_at:nowIso()};
       v.links.unshift(rec);target=rec;result={link_id:rec.id,duplicate:false,link:rec};}
      if (typeof data.saved_folder === "string") target.saved_folder = cleanFolderName(data.saved_folder).slice(0, 60);
      if(Array.isArray(data.tags)&&data.tags.length){
        target.tags=Array.from(new Set([...(target.tags||[]),...data.tags.filter((x:any)=>typeof x==="string").map((x:string)=>x.trim().toLowerCase()).filter(Boolean)]));
      }
      if(string(data.text)&&!target.note)target.note=string(data.text).slice(0,1200);
      if(!string(data.reminder_date)&&Number.isFinite(Number(data.remind_in_days))&&Number(data.remind_in_days)>0){
        const when=new Date();when.setDate(when.getDate()+Math.min(3650,Number(data.remind_in_days)));
        data.reminder_date=when.toISOString().slice(0,10);
      }
      if(string(data.reminder_date)){
        let reminder=v.reminders.find(r=>r.ref_type==="link"&&r.ref_id===target.id&&!r.completed);
        if(!reminder){reminder={id:"rem-"+uid(),ref_id:target.id,ref_type:"link",completed:false,created_at:nowIso()};v.reminders.unshift(reminder);}
        Object.assign(reminder,{title:string(data.reminder_title)||"Review saved link",due_date:data.reminder_date,
          remind_time:string(data.reminder_time)||"09:00"});
        target.reminder_id=reminder.id;
      }
   }else if(route==="/deals/track-price"&&method==="POST"){
      const rec={id:"price-"+uid(),checked_at:nowIso(),...data};
      v.price_snapshots.unshift(rec);result={duplicate:false,record:rec,change:null};
   }else if(route.startsWith("/links/")&&route.endsWith("/opened")&&method==="POST"){
      const id=route.split("/")[2],link=v.links.find(l=>l.id===id);if(!link)notFound();
      link.opened_count=(Number(link.opened_count)||0)+1;link.last_opened_at=nowIso();result=link;
   }else if(route.startsWith("/links/")&&route.endsWith("/remind")&&method==="POST"){
      const id=route.split("/")[2],link=v.links.find(l=>l.id===id);if(!link)notFound();
      let date=string(data.date);
      if(!date){const n=Number(data.days);if(!Number.isFinite(n)||n<1)throw Error("Choose reminder date");
        const d=new Date();d.setDate(d.getDate()+Math.min(3650,n));date=d.toISOString().slice(0,10);}
      let r=v.reminders.find(x=>x.ref_type==="link"&&x.ref_id===id&&!x.completed);
      if(!r){r={id:"rem-"+uid(),ref_type:"link",ref_id:id,completed:false,created_at:nowIso()};v.reminders.unshift(r);}
      Object.assign(r,{title:string(data.title)||"Review saved link",due_date:date,remind_time:"09:00"});
      link.reminder_due=date;link.reminder_id=r.id;result=r;
   }else if(route.startsWith("/links/")&&method==="DELETE"){
      v.links=v.links.filter(l=>l.id!==route.split("/")[2]);result={ok:true};
   }else if(route.startsWith("/links/")&&method==="PATCH"){
      const l=v.links.find(l=>l.id===route.split("/")[2]);if(!l)notFound();Object.assign(l,data);result=l;
   }else if(route.startsWith("/links/")&&route.endsWith("/reminder")&&method==="PUT"){
      const id=route.split("/")[2];const l=v.links.find(l=>l.id===id);if(!l)notFound();
      let r=v.reminders.find(r=>r.ref_type==="link"&&r.ref_id===id&&!r.completed);
      if(!r){r={id:"rem-"+uid(),ref_id:id,ref_type:"link",completed:false};v.reminders.unshift(r)}
      Object.assign(r,{title:data.title,due_date:data.due_date,remind_time:data.remind_time||"09:00"});l.reminder_id=r.id;result=r;
   }else{throw Error("This action needs an optional backend or is not available offline: "+route)}
   await save(v);return result as T;
 });
 const v=await getVault();const accounts:Dict[]=v.accounts.map((a:Dict)=>({...a,
  plans:v.subscriptions.filter(s=>belongsToAccount(s,a))
   .map(s=>({id:s.id,plan:s.plan,status:s.status,provider:s.provider})),
  active_plans:v.subscriptions.filter(s=>belongsToAccount(s,a)&&
    ["Active","Trial"].includes(s.status)).length}));
 const insights=localInsights(v);
 let result:any;
 if(route==="/")result={app:"SubMind",status:"ok",mode:"local"};
 else if(route==="/subscriptions"){result=v.subscriptions.filter(s=>(!params.get("status")||s.status===params.get("status"))&&(!params.get("category")||s.category===params.get("category")))}
 else if(route.startsWith("/subscriptions/"))result=v.subscriptions.find(s=>s.id===route.split("/")[2])||notFound();
 else if(route==="/accounts")result=accounts;
 else if(route.startsWith("/accounts/"))result=accounts.find(s=>s.id===route.split("/")[2])||notFound();
 else if(route==="/insights")result=insights;
 else if(route==="/vault/dashboard")result={monthly_by_currency:insights.monthly_by_currency,active_subscriptions:insights.active_count,
  accounts:accounts.length,links:v.links.length,saved_plans:v.watchlist.length,needs_review:v.review_queue.length,
  renewals_30d:insights.renewals_30d,trials_ending:insights.trials_ending};
 else if(route==="/watchlist")result=v.watchlist.filter(x=>!["Moved to plans","Subscribed"].includes(String(x.status)));
 else if(route.startsWith("/watchlist/"))result=v.watchlist.find(x=>x.id===route.split("/")[2])||notFound();
 else if(route==="/deals/codes")result=v.promo_codes;
 else if(route==="/promo/sources")result=v.promo_sources;
 else if(route==="/promo/findings")result=v.promo_findings;
 else if(route==="/notes")result=[...v.notes].sort((a,b)=>String(b.updated_at||"").localeCompare(String(a.updated_at||"")));
 else if(route==="/prompts")result=v.prompts;
 else if(route.startsWith("/prompts/"))result=v.prompts.find(x=>x.id===route.split("/")[2])||notFound();
 else if(route==="/mailboxes")result=v.mailboxes;
 else if(route==="/review-queue")result=v.review_queue.filter(x=>x.status==="needs_review");
 else if(route==="/deals/price-history")result=v.price_snapshots.filter(x=>!params.get("provider")||normalized(x.provider).includes(normalized(params.get("provider"))));
 else if(route==="/link-folders")result=v.link_folders.map(folder => cleanFolderName(folder.name)).filter(Boolean);
 else if(route==="/links")result=v.links.filter(l=>!params.get("source")||params.get("source")==="All"||lower(l.source)===lower(params.get("source")));
 else if(route==="/links/tags"){
    const counts=new Map<string,number>();
    for(const link of v.links)for(const tag of (link.tags||[]))counts.set(String(tag),(counts.get(String(tag))||0)+1);
    result=[...counts].map(([tag,count])=>({tag,count})).sort((a,b)=>b.count-a.count);
 }
 else if(route.startsWith("/links/")&&route.endsWith("/reminder"))result=v.reminders.find(r=>r.ref_type==="link"&&r.ref_id===route.split("/")[2]&&!r.completed)||null;
 else if(route.startsWith("/links/"))result=v.links.find(x=>x.id===route.split("/")[2])||notFound();
 else if(route==="/reminders")result=v.reminders;
 else if(route==="/smart/tasks")result=v.smart_tasks;
 else if(route==="/smart/suggestions")result=buildFollowUpSuggestions(v);
 else if(route==="/settings")result=v.settings;
 else if(route==="/inbox"){
    const tab=lower(params.get("tab")||"needs_review");
    result=v.review_queue.filter(x=>!x.deleted_at).filter(x=>
      tab==="all"||(tab==="needs_review"?["needs_review","pending","needs_confirmation","duplicate"].includes(string(x.status)):
      tab==="auto_added"?["auto_added","added","approved"].includes(string(x.status)):
      tab==="duplicates"?["duplicate","merged"].includes(string(x.status)):lower(x.status)===tab));
 }else if(route.startsWith("/inbox/")){
    result=v.review_queue.find(x=>x.id===route.split("/")[2]&&!x.deleted_at)||notFound();
 }else if(route==="/memory/dashboard"){
    const currency=string(v.settings.currency)||"AED";
    const radar=v.subscriptions.filter(x=>["Active","Trial"].includes(x.status)).map(x=>{
      const deadline=dueDate(x),days=futureDays(deadline);
      return {id:x.id,provider:x.provider,plan:x.plan,days_left:days,charge_date:deadline,
        cancel_by:deadline,price:x.price,currency:x.currency,is_trial:x.status==="Trial",
        urgency:days!==null&&days<=3?"urgent":days!==null&&days<=7?"soon":"later",
        account_email:x.account_email,where:{
          url:x.cancel_url||null,source:x.cancel_url?"saved":"unknown",
          steps:x.cancel_url?"Open your saved cancellation page. Confirm the provider has processed the cancellation.":"Cancellation route not confirmed. Check the provider billing or membership settings."
        }};
    }).filter(x=>x.days_left!==null&&x.days_left>=0&&x.days_left<=30)
      .sort((a,b)=>(a.days_left??99)-(b.days_left??99));
    const accountMap=new Map<string,Dict[]>();
    for(const sub of v.subscriptions){const mail=string(sub.account_email)||"unknown";
      accountMap.set(mail,[...(accountMap.get(mail)||[]),sub]);}
    const missing=v.subscriptions.map(x=>{
      const fields:string[]=[];
      if(!string(x.account_email))fields.push("account_email");
      if(!dueDate(x))fields.push("renewal_date");
      if(x.price==null)fields.push("price");
      if(!string(x.currency))fields.push("currency");
      if(x.status==="Unknown")fields.push("status");
      return {...x,missing:fields};
    }).filter(x=>x.missing.length).slice(0,100);
    const promos=v.promo_codes.map((p:Dict)=>({...p,code:string(p.code),ref_id:p.id,
      description:string(p.description||p.discount_text),expires:p.expiry_date||null,
      days_left:futureDays(p.expiry_date)})).filter(p=>p.code).slice(0,100);
    const dont_forget=v.links.map(l=>{
      const reminder=v.reminders.find(r=>r.ref_type==="link"&&r.ref_id===l.id&&!r.completed);
      const date=string(l.reminder_due||reminder?.due_date);
      const age=Math.max(0,Math.floor((Date.now()-(Date.parse(l.created_at)||Date.now()))/86400000));
      const reason=date?"reminder":!l.opened_count&&age>=7?"unopened":null;
      return reason?{...l,reason,due_date:date||null,days_left:date?futureDays(date):null,age_days:age}:null;
    }).filter(Boolean).slice(0,50);
    result={currency,cancel_radar:radar,urgent_count:radar.filter(x=>(x.days_left??99)<=3).length,
      promos,accounts_by_email:[...accountMap].map(([email,subscriptions])=>{
        const currencies=new Set(subscriptions.filter(x=>x.price!=null).map(x=>x.currency));
        const charges=subscriptions.map(x=>charge(x));
        return {email,subscriptions,monthly_total:currencies.size<=1&&charges.every(x=>x!==null)?
          charges.reduce((a,b)=>a+(b||0),0):null};
      }),missing_info:missing,dont_forget,links:v.links.slice(0,40),accounts:v.accounts.length};
 }else if(route==="/ai/compare"){
    result={items:[],comparison:"Choose two saved plans to compare. Prices and benefits not present in your vault remain unknown."};
 } else if(route==="/graph")result=graphFromVault(v);
 else if(route.startsWith("/search")){
   const q=lower(params.get("q")).trim();const has=(x:Dict)=>lower([x.provider,x.title,x.text,x.code,x.url,x.email,x.plan,(x.tags||[]).join(" ")].join(" ")).includes(q);
   result={subscriptions:v.subscriptions.filter(has).slice(0,50),links:v.links.filter(has).slice(0,50),
     prompts:v.prompts.filter(has).slice(0,50),promos:v.promo_codes.filter(has).slice(0,50),promo_findings:v.promo_findings.filter(has).slice(0,50),
     accounts:v.accounts.filter(has).slice(0,50),plans:v.watchlist.filter(has).slice(0,50),reminders:v.reminders.filter(has).slice(0,50)};
 }
 else throw Error("This feature requires a backend or AI API configuration: "+route);
 return result as T;
}
