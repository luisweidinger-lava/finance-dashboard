import { useState, useEffect, useCallback, useRef } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { supabase } from "./supabase";
import { loadAllData, saveTransactions, savePortfolio, createMonth } from "./db";
import Auth from "./Auth";

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const fmt  = n => new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR",maximumFractionDigits:0}).format(n);
const fmtD = n => new Intl.NumberFormat("de-DE",{style:"currency",currency:"EUR",minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
function parseDateDE(s){ try{ const [d,m,y]=(s||"").split(".").map(Number); return new Date(y,m-1,d); }catch{ return new Date(0); } }

function computeStats(data){
  const txns = data.transactions || [];
  const income   = txns.filter(t=>t.amount>0).reduce((s,t)=>s+t.amount,0);
  const expenses = txns.filter(t=>t.amount<0).reduce((s,t)=>s+Math.abs(t.amount),0);
  const net = income - expenses;
  const savingsRate = income>0?(net/income)*100:0;
  const portfolioTotal = (data.portfolio||[]).reduce((s,p)=>s+p.shares*p.currentPrice,0);
  return { income, expenses, net, savingsRate, portfolioTotal,
    incomeCount: txns.filter(t=>t.amount>0).length,
    expenseCount: txns.filter(t=>t.amount<0).length };
}

const GREYS = ["#1c1c1e","#3a3a3c","#48484a","#636366","#8e8e93","#aeaeb2","#c7c7cc","#d1d1d6"];
const CAT_EMOJI = {
  Versicherung:"🛡️", Abonnements:"📱", Wohnen:"🏠", Studium:"🎓",
  Telefon:"📞", Sport:"💪", Spenden:"💚", Lebensmittel:"🛒",
  Restaurant:"🍽️", DB:"🚂", PayPal:"💸", Snacks:"☕", Sonstiges:"📦",
  Einkommen:"💼", Aktienverkauf:"📈",
};
const CATS = ["Einkommen","Aktienverkauf","Versicherung","Wohnen","Abonnements","Studium","Telefon","Sport","Spenden","Lebensmittel","Restaurant","DB","PayPal","Snacks","Sonstiges"];
const FIX_GROUPS = ["","Versicherung","Wohnen","Abonnements","Studium","Telefon","Sport","Spenden"];

// ─── UI ATOMS ─────────────────────────────────────────────────────────────────
const Card = ({children,style={}}) => (
  <div style={{background:"#fff",borderRadius:18,boxShadow:"0 1px 5px rgba(0,0,0,0.07)",marginBottom:12,...style}}>
    {children}
  </div>
);

const KPICard = ({label,value,sub,dark=false}) => (
  <div style={{background:dark?"#1c1c1e":"#fff",borderRadius:18,padding:"16px 18px",boxShadow:"0 1px 5px rgba(0,0,0,0.07)",flex:1,minWidth:0}}>
    <div style={{fontSize:10,fontWeight:700,color:dark?"#636366":"#8e8e93",letterSpacing:"0.07em",textTransform:"uppercase",marginBottom:5}}>{label}</div>
    <div style={{fontSize:20,fontWeight:800,letterSpacing:"-0.5px",color:dark?"#fff":"#1c1c1e"}}>{value}</div>
    {sub&&<div style={{fontSize:11,color:dark?"#48484a":"#8e8e93",marginTop:3}}>{sub}</div>}
  </div>
);

const SecLabel = ({children,right}) => (
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,marginTop:4}}>
    <span style={{fontSize:10,fontWeight:700,color:"#8e8e93",letterSpacing:"0.07em",textTransform:"uppercase"}}>{children}</span>
    {right&&<span style={{fontSize:11,fontWeight:700,color:"#1c1c1e"}}>{right}</span>}
  </div>
);

function StableInput({ value, onChange, placeholder, style, type="text" }) {
  const ref = useRef(null);
  const lastVal = useRef(value);
  useEffect(() => {
    if (ref.current && ref.current.value !== value && value !== lastVal.current) {
      ref.current.value = value;
    }
    lastVal.current = value;
  }, [value]);
  return (
    <input
      ref={ref}
      type={type}
      defaultValue={value}
      placeholder={placeholder}
      style={style}
      onChange={e => { lastVal.current = e.target.value; onChange(e.target.value); }}
    />
  );
}

function StableSelect({ value, onChange, children, style }) {
  const [localVal, setLocalVal] = useState(value);
  return (
    <select
      value={localVal}
      style={style}
      onChange={e => {
        setLocalVal(e.target.value);
        onChange(e.target.value);
      }}
    >
      {children}
    </select>
  );
}

// ─── COLLAPSIBLE EXPENSE GROUP ────────────────────────────────────────────────
function ExpenseGroup({ groupName, items }) {
  const [open, setOpen] = useState(false);
  const total = items.reduce((s,t)=>s+Math.abs(t.amount),0);
  return (
    <div style={{borderBottom:"1px solid #f2f2f7"}}>
      <button onClick={()=>setOpen(o=>!o)} style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"13px 18px",background:"none",border:"none",cursor:"pointer",textAlign:"left",fontFamily:"inherit"}}>
        <span style={{fontSize:17,width:26,textAlign:"center",flexShrink:0}}>{CAT_EMOJI[groupName]||"📋"}</span>
        <span style={{flex:1,fontSize:13,fontWeight:600,color:"#1c1c1e"}}>{groupName}</span>
        <span style={{fontSize:11,color:"#aeaeb2",marginRight:6}}>{items.length} Pos.</span>
        <span style={{fontSize:13,fontWeight:700,color:"#1c1c1e",marginRight:6}}>{fmt(total)}</span>
        <span style={{fontSize:13,color:"#c7c7cc",transform:open?"rotate(90deg)":"none",transition:"transform 0.18s",display:"inline-block"}}>›</span>
      </button>
      {open && (
        <div style={{background:"#f9f9fb",borderTop:"1px solid #f2f2f7"}}>
          {items.map((t,i)=>(
            <div key={t.id} style={{display:"flex",alignItems:"center",padding:"10px 18px 10px 54px",borderBottom:i<items.length-1?"1px solid #f2f2f7":"none",gap:8}}>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:12,color:"#1c1c1e",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.description}</div>
                <div style={{fontSize:10,color:"#aeaeb2",marginTop:1}}>{t.date}</div>
              </div>
              <div style={{fontSize:12,fontWeight:600,color:"#636366",flexShrink:0}}>{fmtD(Math.abs(t.amount))}</div>
            </div>
          ))}
          <div style={{padding:"8px 18px",borderTop:"1px solid #f2f2f7",textAlign:"right"}}>
            <span style={{fontSize:11,fontWeight:800,color:"#1c1c1e"}}>∑ {fmt(total)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── OVERVIEW TAB ─────────────────────────────────────────────────────────────
function OverviewTab({ data }) {
  const { income, expenses, net, savingsRate, portfolioTotal, incomeCount, expenseCount } = computeStats(data);
  const txns = data.transactions || [];
  const expTxns = txns.filter(t=>t.amount<0);
  const fixTxns = expTxns.filter(t=>t.fixGroup);
  const varTxns = expTxns.filter(t=>!t.fixGroup);
  const fixTotal = fixTxns.reduce((s,t)=>s+Math.abs(t.amount),0);
  const varTotal = varTxns.reduce((s,t)=>s+Math.abs(t.amount),0);
  const fixGroups = fixTxns.reduce((a,t)=>{ (a[t.fixGroup]=a[t.fixGroup]||[]).push(t);return a; },{});
  const varGroups = varTxns.reduce((a,t)=>{ (a[t.category]=a[t.category]||[]).push(t);return a; },{});
  const byCat = expTxns.reduce((a,t)=>{ a[t.category]=(a[t.category]||0)+Math.abs(t.amount);return a; },{});
  const pieData = Object.entries(byCat).map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value).slice(0,7);
  const portByType = (data.portfolio||[]).reduce((a,p)=>{ const v=p.shares*p.currentPrice; a[p.type]=(a[p.type]||0)+v;return a; },{});

  return (
    <div>
      <div style={{display:"flex",gap:10,marginBottom:10}}>
        <KPICard label="Einnahmen" value={fmt(income)} sub={`${incomeCount} Transaktionen`}/>
        <KPICard label="Ausgaben"  value={fmt(expenses)} sub={`${expenseCount} Transaktionen`}/>
      </div>
      <div style={{display:"flex",gap:10,marginBottom:14}}>
        <KPICard label="Netto" value={fmt(net)} sub={`Sparquote ${savingsRate.toFixed(1)}%`} dark={net>=0}/>
        <KPICard label="Portfolio" value={fmt(portfolioTotal)} sub="Aktueller Stand"/>
      </div>

      <Card style={{padding:"16px 18px"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
          <span style={{fontSize:12,fontWeight:600,color:"#3a3a3c"}}>Sparquote</span>
          <span style={{fontSize:14,fontWeight:800,color:"#1c1c1e"}}>{savingsRate.toFixed(1)}%</span>
        </div>
        <div style={{background:"#f2f2f7",borderRadius:8,height:9,overflow:"hidden"}}>
          <div style={{width:`${Math.max(0,Math.min(100,savingsRate))}%`,height:"100%",background:"#1c1c1e",borderRadius:8,transition:"width 0.6s"}}/>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",marginTop:8,fontSize:11,color:"#8e8e93"}}>
          <span>🔒 Fix: <b style={{color:"#3a3a3c"}}>{fmt(fixTotal)}</b></span>
          <span>〰 Var: <b style={{color:"#3a3a3c"}}>{fmt(varTotal)}</b></span>
        </div>
      </Card>

      <Card style={{padding:"16px 18px"}}>
        <SecLabel>Ausgaben nach Kategorie — {data.month}</SecLabel>
        <div style={{display:"flex",alignItems:"center",gap:14}}>
          <ResponsiveContainer width={130} height={130}>
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" innerRadius={38} outerRadius={62} dataKey="value" strokeWidth={2} stroke="#f9f9fb">
                {pieData.map((_,i)=><Cell key={i} fill={GREYS[i%GREYS.length]}/>)}
              </Pie>
              <Tooltip formatter={v=>fmtD(v)} contentStyle={{borderRadius:10,border:"none",boxShadow:"0 4px 16px rgba(0,0,0,0.10)",fontSize:11}}/>
            </PieChart>
          </ResponsiveContainer>
          <div style={{flex:1,display:"flex",flexDirection:"column",gap:5}}>
            {pieData.map((d,i)=>(
              <div key={d.name} style={{display:"flex",alignItems:"center",gap:7}}>
                <div style={{width:7,height:7,borderRadius:"50%",background:GREYS[i%GREYS.length],flexShrink:0}}/>
                <span style={{fontSize:11,color:"#3a3a3c",flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{d.name}</span>
                <span style={{fontSize:11,fontWeight:700,color:"#1c1c1e"}}>{fmt(d.value)}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <SecLabel right={fmt(fixTotal)}>🔒 Fixkosten</SecLabel>
      <Card style={{padding:0,overflow:"hidden"}}>
        {Object.entries(fixGroups).sort((a,b)=>b[1].reduce((s,t)=>s+Math.abs(t.amount),0)-a[1].reduce((s,t)=>s+Math.abs(t.amount),0))
          .map(([grp,items])=><ExpenseGroup key={grp} groupName={grp} items={items}/>)}
      </Card>

      <SecLabel right={fmt(varTotal)}>〰 Variable Kosten</SecLabel>
      <Card style={{padding:0,overflow:"hidden"}}>
        {Object.entries(varGroups).sort((a,b)=>b[1].reduce((s,t)=>s+Math.abs(t.amount),0)-a[1].reduce((s,t)=>s+Math.abs(t.amount),0))
          .map(([grp,items])=><ExpenseGroup key={grp} groupName={grp} items={items}/>)}
      </Card>

      <SecLabel right={fmt(portfolioTotal)}>📈 Portfolio Allokation</SecLabel>
      <Card style={{padding:"16px 18px"}}>
        {Object.entries(portByType).sort((a,b)=>b[1]-a[1]).map(([type,val])=>{
          const share=(val/portfolioTotal)*100;
          return (
            <div key={type} style={{marginBottom:12}}>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                <span style={{fontSize:12,color:"#3a3a3c",fontWeight:500}}>{type}</span>
                <span style={{fontSize:12,fontWeight:700,color:"#1c1c1e"}}>{fmt(val)} <span style={{color:"#8e8e93",fontWeight:400}}>({share.toFixed(0)}%)</span></span>
              </div>
              <div style={{background:"#f2f2f7",borderRadius:6,height:6}}>
                <div style={{width:`${share}%`,height:"100%",background:"#1c1c1e",borderRadius:6}}/>
              </div>
            </div>
          );
        })}
      </Card>
    </div>
  );
}

// ─── MONTH PILL BAR ───────────────────────────────────────────────────────────
function MonthPills({ allMonths, activeMonth, onSelect }) {
  const shortLabel = m => m.month
    .replace("Januar","Jan").replace("Februar","Feb").replace("März","Mär")
    .replace("April","Apr").replace("Mai","Mai").replace("Juni","Jun")
    .replace("Juli","Jul").replace("August","Aug").replace("September","Sep")
    .replace("Oktober","Okt").replace("November","Nov").replace("Dezember","Dez")
    .replace(" 20","'");
  return (
    <div style={{display:"flex",gap:6,overflowX:"auto",paddingBottom:4,scrollbarWidth:"none",WebkitOverflowScrolling:"touch"}}>
      {allMonths.map(m => {
        const active = m.key === activeMonth;
        return (
          <button key={m.key} onClick={()=>onSelect(m.key)} style={{
            flexShrink:0, border:"none", borderRadius:20,
            padding:"6px 16px", fontSize:12, fontWeight:700,
            background: active ? "#1c1c1e" : "rgba(255,255,255,0.85)",
            color: active ? "#fff" : "#636366",
            boxShadow: active ? "0 1px 4px rgba(0,0,0,0.22)" : "0 1px 3px rgba(0,0,0,0.08)",
            cursor:"pointer", fontFamily:"inherit", transition:"all 0.15s",
            whiteSpace:"nowrap",
          }}>{shortLabel(m)}</button>
        );
      })}
    </div>
  );
}

// ─── TRANSACTIONS TAB ─────────────────────────────────────────────────────────
function TransactionsTab({ data, onUpdateTransactions }) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);

  const formRef = useRef({ date:"", amount:"", description:"", category:"Sonstiges", fixGroup:"" });
  const [formKey, setFormKey] = useState(0);

  const allTxns = data.transactions || [];
  const txns = [...allTxns].sort((a,b)=>parseDateDE(b.date)-parseDateDE(a.date));

  const filtered = txns.filter(t => {
    if (filter==="income" && t.amount<=0) return false;
    if (filter==="expense" && t.amount>=0) return false;
    if (search && !t.description.toLowerCase().includes(search.toLowerCase()) && !t.category.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const totalShown = filtered.reduce((s,t)=>s+t.amount,0);

  const openAdd = () => {
    formRef.current = { date:"", amount:"", description:"", category:"Sonstiges", fixGroup:"" };
    setEditId(null); setFormKey(k=>k+1); setShowForm(true);
  };

  const openEdit = t => {
    formRef.current = { date:t.date, amount:String(t.amount), description:t.description, category:t.category, fixGroup:t.fixGroup||"" };
    setEditId(t.id); setFormKey(k=>k+1); setShowForm(true);
  };

  const cancel = () => { setShowForm(false); setEditId(null); };

  const save = () => {
    const f = formRef.current;
    if (!f.description || !f.amount || !f.date) { alert("Datum, Betrag und Beschreibung sind Pflichtfelder"); return; }
    const tx = { id: editId||Date.now(), date:f.date, amount:parseFloat(f.amount), description:f.description, category:f.category||"Sonstiges", fixGroup:f.fixGroup||null };
    const updated = editId ? allTxns.map(t=>t.id===editId?tx:t) : [...allTxns, tx];
    onUpdateTransactions(updated);
    cancel();
  };

  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const del = id => {
    if (pendingDeleteId === id) {
      onUpdateTransactions(allTxns.filter(t=>t.id!==id));
      setPendingDeleteId(null);
    } else {
      setPendingDeleteId(id);
    }
  };
  const cancelDelete = () => setPendingDeleteId(null);

  const inp = { border:"none", background:"#f2f2f7", borderRadius:10, padding:"10px 12px", fontSize:13, color:"#1c1c1e", outline:"none", width:"100%", boxSizing:"border-box", fontFamily:"inherit" };

  return (
    <div>
      <StableInput value={search} onChange={setSearch} placeholder="🔍  Suchen…" style={{...inp, marginBottom:12}}/>

      <div style={{display:"flex",background:"#f2f2f7",borderRadius:12,padding:3,gap:2,marginBottom:12}}>
        {[["all","Alle"],["income","Einnahmen"],["expense","Ausgaben"]].map(([k,l])=>(
          <button key={k} onClick={()=>setFilter(k)} style={{flex:1,border:"none",borderRadius:9,padding:"8px 4px",fontSize:12,fontWeight:600,background:filter===k?"#fff":"transparent",color:filter===k?"#1c1c1e":"#8e8e93",boxShadow:filter===k?"0 1px 3px rgba(0,0,0,0.10)":"none",cursor:"pointer",fontFamily:"inherit"}}>{l}</button>
        ))}
      </div>

      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
        <span style={{fontSize:12,color:"#8e8e93"}}>{filtered.length} Einträge · <b style={{color:totalShown>=0?"#1c1c1e":"#636366"}}>{fmtD(totalShown)}</b></span>
        <button onClick={showForm?cancel:openAdd} style={{background:showForm?"#f2f2f7":"#1c1c1e",color:showForm?"#3a3a3c":"#fff",border:"none",borderRadius:10,padding:"8px 16px",fontSize:12,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
          {showForm?"Abbrechen":"+ Transaktion"}
        </button>
      </div>

      {showForm && (
        <Card style={{padding:"18px",marginBottom:12}} key={formKey}>
          <div style={{fontSize:14,fontWeight:800,color:"#1c1c1e",marginBottom:14}}>{editId?"Bearbeiten":"Neue Transaktion"}</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10}}>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Datum</div>
              <StableInput value={formRef.current.date} onChange={v=>{ formRef.current.date=v; }} placeholder="22.04.2026" style={inp}/>
            </div>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Betrag (€)</div>
              <StableInput value={formRef.current.amount} onChange={v=>{ formRef.current.amount=v; }} placeholder="-750 oder +4146" style={inp}/>
            </div>
          </div>
          <div style={{marginBottom:10}}>
            <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Beschreibung</div>
            <StableInput value={formRef.current.description} onChange={v=>{ formRef.current.description=v; }} placeholder="z.B. Gehalt April" style={inp}/>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:14}}>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Kategorie</div>
              <StableSelect value={formRef.current.category} onChange={v=>{ formRef.current.category=v; }} style={{...inp,cursor:"pointer"}}>
                {CATS.map(c=><option key={c}>{c}</option>)}
              </StableSelect>
            </div>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Fixkosten-Gruppe</div>
              <StableSelect value={formRef.current.fixGroup||""} onChange={v=>{ formRef.current.fixGroup=v||null; }} style={{...inp,cursor:"pointer"}}>
                {FIX_GROUPS.map(c=><option key={c} value={c}>{c||"— variabel —"}</option>)}
              </StableSelect>
            </div>
          </div>
          <button onClick={save} style={{width:"100%",background:"#1c1c1e",color:"#fff",border:"none",borderRadius:12,padding:"13px",fontSize:14,fontWeight:800,cursor:"pointer",fontFamily:"inherit"}}>
            {editId?"Änderungen speichern":"Hinzufügen"}
          </button>
        </Card>
      )}

      <Card style={{padding:0,overflow:"hidden"}}>
        {filtered.length===0 && <div style={{padding:"28px",textAlign:"center",color:"#8e8e93",fontSize:13}}>Keine Einträge</div>}
        {filtered.map((t,i)=>{
          const isPending = pendingDeleteId === t.id;
          return (
            <div key={t.id} onClick={()=>{ if(isPending) cancelDelete(); }} style={{display:"flex",alignItems:"center",padding:"12px 12px 12px 16px",gap:8,borderBottom:i<filtered.length-1?"1px solid #f2f2f7":"none",background:isPending?"#fff5f5":"#fff",transition:"background 0.15s"}}>
              <span style={{fontSize:17,width:24,textAlign:"center",flexShrink:0}}>{CAT_EMOJI[t.category]||(t.amount>=0?"💰":"📤")}</span>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:13,fontWeight:500,color:isPending?"#c53929":"#1c1c1e",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.description}</div>
                <div style={{fontSize:10,color:isPending?"#e57373":"#8e8e93",marginTop:2}}>
                  {isPending ? "Nochmal tippen zum Löschen" : `${t.date} · ${t.category}${t.fixGroup?" · FIX":""}`}
                </div>
              </div>
              <div style={{fontSize:13,fontWeight:700,color:t.amount>=0?"#1c1c1e":"#636366",flexShrink:0}}>{t.amount>=0?"+":""}{fmtD(t.amount)}</div>
              {!isPending && <button onClick={e=>{e.stopPropagation();openEdit(t);}} style={{background:"none",border:"none",color:"#aeaeb2",cursor:"pointer",fontSize:13,padding:"4px",lineHeight:1}} title="Bearbeiten">✎</button>}
              <button
                onClick={e=>{e.stopPropagation();del(t.id);}}
                style={{background:isPending?"#c53929":"none",border:"none",color:isPending?"#fff":"#d1d1d6",cursor:"pointer",fontSize:isPending?11:16,fontWeight:isPending?700:400,padding:isPending?"4px 8px":"4px",borderRadius:isPending?8:0,lineHeight:1,transition:"all 0.15s",fontFamily:"inherit"}}
                title="Löschen"
              >{isPending?"Löschen":"×"}</button>
            </div>
          );
        })}
      </Card>
    </div>
  );
}

// ─── PORTFOLIO EDIT MODAL ─────────────────────────────────────────────────────
function PortfolioEditModal({ position, onSave, onClose }) {
  const [mode, setMode] = useState("update");
  const formRef = useRef({
    currentPrice: String(position.currentPrice),
    shares: String(position.shares),
    tradeShares: "",
    tradePrice: "",
    broker: position.broker,
  });
  const [, forceRender] = useState(0);

  const inp = { border:"none", background:"#f2f2f7", borderRadius:10, padding:"10px 12px", fontSize:13, color:"#1c1c1e", outline:"none", width:"100%", boxSizing:"border-box", fontFamily:"inherit" };

  const handleSave = () => {
    const f = formRef.current;
    let updated = { ...position };
    const tradeShares = parseFloat(f.tradeShares)||0;
    const tradePrice  = parseFloat(f.tradePrice)||0;
    const newPrice    = parseFloat(f.currentPrice)||position.currentPrice;

    if (mode === "update") {
      updated.currentPrice = newPrice;
      updated.broker = f.broker;
    } else if (mode === "buy") {
      const totalShares = position.shares + tradeShares;
      const newAvgBuy   = ((position.shares * position.buyPrice) + (tradeShares * tradePrice)) / totalShares;
      updated.shares      = totalShares;
      updated.buyPrice    = parseFloat(newAvgBuy.toFixed(4));
      updated.currentPrice= tradePrice || position.currentPrice;
    } else if (mode === "sell_partial") {
      updated.shares       = Math.max(0, position.shares - tradeShares);
      updated.currentPrice = tradePrice || position.currentPrice;
    } else if (mode === "sell_full") {
      updated.shares = 0;
      updated.currentPrice = tradePrice || position.currentPrice;
    }
    onSave(updated);
  };

  const modes = [
    { key:"update",       label:"Kurs aktualisieren" },
    { key:"buy",          label:"Nachkauf"            },
    { key:"sell_partial", label:"Teilverkauf"         },
    { key:"sell_full",    label:"Vollverkauf"         },
  ];

  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.4)",backdropFilter:"blur(8px)",display:"flex",alignItems:"flex-end",justifyContent:"center",zIndex:1000}} onClick={onClose}>
      <div style={{background:"#fff",borderRadius:"24px 24px 0 0",padding:"24px 20px 40px",width:"100%",maxWidth:480,boxSizing:"border-box"}} onClick={e=>e.stopPropagation()}>
        <div style={{width:40,height:4,background:"#e5e5ea",borderRadius:2,margin:"0 auto 20px"}}/>
        <div style={{fontSize:15,fontWeight:800,color:"#1c1c1e",marginBottom:4,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{position.name}</div>
        <div style={{fontSize:12,color:"#8e8e93",marginBottom:16}}>{position.broker} · {position.shares} Anteile · Kauf: {fmtD(position.buyPrice)}</div>

        <div style={{display:"flex",background:"#f2f2f7",borderRadius:12,padding:3,gap:2,marginBottom:16}}>
          {modes.map(m=>(
            <button key={m.key} onClick={()=>setMode(m.key)} style={{flex:1,border:"none",borderRadius:9,padding:"6px 2px",fontSize:10,fontWeight:700,background:mode===m.key?"#fff":"transparent",color:mode===m.key?"#1c1c1e":"#8e8e93",boxShadow:mode===m.key?"0 1px 3px rgba(0,0,0,0.10)":"none",cursor:"pointer",fontFamily:"inherit",lineHeight:1.3}}>{m.label}</button>
          ))}
        </div>

        {(mode==="update") && (
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:16}}>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Aktueller Kurs (€)</div>
              <StableInput value={formRef.current.currentPrice} onChange={v=>{formRef.current.currentPrice=v;}} placeholder={String(position.currentPrice)} style={inp}/>
            </div>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Broker</div>
              <StableInput value={formRef.current.broker} onChange={v=>{formRef.current.broker=v;}} placeholder={position.broker} style={inp}/>
            </div>
          </div>
        )}

        {(mode==="buy") && (
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:16}}>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Neue Anteile</div>
              <StableInput value={formRef.current.tradeShares} onChange={v=>{formRef.current.tradeShares=v;}} placeholder="z.B. 5" style={inp}/>
            </div>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Kaufkurs (€)</div>
              <StableInput value={formRef.current.tradePrice} onChange={v=>{formRef.current.tradePrice=v;}} placeholder="z.B. 175.00" style={inp}/>
            </div>
          </div>
        )}

        {(mode==="sell_partial") && (
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:16}}>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Verkaufte Anteile</div>
              <StableInput value={formRef.current.tradeShares} onChange={v=>{formRef.current.tradeShares=v;}} placeholder={`max ${position.shares}`} style={inp}/>
            </div>
            <div>
              <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Verkaufskurs (€)</div>
              <StableInput value={formRef.current.tradePrice} onChange={v=>{formRef.current.tradePrice=v;}} placeholder="z.B. 175.00" style={inp}/>
            </div>
          </div>
        )}

        {(mode==="sell_full") && (
          <div style={{marginBottom:16}}>
            <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:5}}>Verkaufskurs (€)</div>
            <StableInput value={formRef.current.tradePrice} onChange={v=>{formRef.current.tradePrice=v;}} placeholder="z.B. 175.00" style={inp}/>
            <div style={{marginTop:8,padding:"10px 12px",background:"#f9f9fb",borderRadius:10,fontSize:12,color:"#636366"}}>
              ⚠️ Position wird auf 0 Anteile gesetzt und bleibt als Historie sichtbar.
            </div>
          </div>
        )}

        <button onClick={handleSave} style={{width:"100%",background:"#1c1c1e",color:"#fff",border:"none",borderRadius:14,padding:"14px",fontSize:14,fontWeight:800,cursor:"pointer",fontFamily:"inherit"}}>
          Speichern
        </button>
      </div>
    </div>
  );
}

// ─── PORTFOLIO TAB ────────────────────────────────────────────────────────────
function PortfolioTab({ data, onUpdatePortfolio }) {
  const [editPos, setEditPos] = useState(null);
  const port = data.portfolio || [];
  const total = port.reduce((s,p)=>s+p.shares*p.currentPrice,0);
  const totalGV = port.reduce((s,p)=>s+(p.currentPrice-p.buyPrice)*p.shares,0);

  const handleSave = updated => {
    onUpdatePortfolio(port.map(p=>p.id===updated.id?updated:p));
    setEditPos(null);
  };

  return (
    <div>
      {editPos && <PortfolioEditModal position={editPos} onSave={handleSave} onClose={()=>setEditPos(null)}/>}

      <div style={{display:"flex",gap:10,marginBottom:14}}>
        <KPICard label="Gesamtwert" value={fmt(total)} sub="Aktueller Stand"/>
        <KPICard label="G/V gesamt" value={`${totalGV>=0?"+":""}${fmt(totalGV)}`} dark={totalGV>=0}/>
      </div>
      <SecLabel>Positionen ({port.length})</SecLabel>

      {port.map(p=>{
        const val = p.shares*p.currentPrice;
        const gv  = (p.currentPrice-p.buyPrice)*p.shares;
        const gvPct = p.buyPrice>0?((p.currentPrice-p.buyPrice)/p.buyPrice)*100:0;
        const share = total>0?(val/total)*100:0;
        return (
          <Card key={p.id} style={{padding:"15px 18px"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
              <div style={{flex:1,minWidth:0,paddingRight:8}}>
                <div style={{fontSize:12,fontWeight:700,color:"#1c1c1e",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div>
                <div style={{fontSize:10,color:"#8e8e93",marginTop:2}}>{p.broker} · {p.type}{p.shares===0?" · ✓ Vollständig verkauft":""}</div>
              </div>
              <div style={{display:"flex",alignItems:"flex-start",gap:8,flexShrink:0}}>
                <div style={{textAlign:"right"}}>
                  <div style={{fontSize:15,fontWeight:800,color:"#1c1c1e"}}>{fmt(val)}</div>
                  <div style={{fontSize:11,fontWeight:600,color:gv>=0?"#3a3a3c":"#8e8e93"}}>{gv>=0?"+":""}{fmt(gv)} ({gvPct>=0?"+":""}{gvPct.toFixed(1)}%)</div>
                </div>
                <button onClick={()=>setEditPos(p)} title="Position bearbeiten" style={{background:"#f2f2f7",border:"none",borderRadius:9,width:32,height:32,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:14,flexShrink:0,marginTop:1}}>
                  ✎
                </button>
              </div>
            </div>
            <div style={{display:"flex",gap:12,fontSize:10,color:"#8e8e93",marginBottom:8}}>
              <span>Anteile: <b style={{color:"#3a3a3c"}}>{p.shares}</b></span>
              <span>Kauf: <b style={{color:"#3a3a3c"}}>{fmtD(p.buyPrice)}</b></span>
              <span>Kurs: <b style={{color:"#3a3a3c"}}>{fmtD(p.currentPrice)}</b></span>
            </div>
            {total>0 && <>
              <div style={{background:"#f2f2f7",borderRadius:4,height:4}}>
                <div style={{width:`${share}%`,height:"100%",background:"#1c1c1e",borderRadius:4}}/>
              </div>
              <div style={{fontSize:10,color:"#aeaeb2",marginTop:3,textAlign:"right"}}>{share.toFixed(1)}% des Portfolios</div>
            </>}
          </Card>
        );
      })}
    </div>
  );
}

// ─── NEW MONTH ROW ────────────────────────────────────────────────────────────
function NewMonthRow({ row, onUpdate, onRemove, inp, tdS }) {
  const [category, setCategory] = useState(row.category || "Sonstiges");
  const [fixGroup, setFixGroup] = useState(row.fixGroup || "");

  const handleCat = v => { setCategory(v); onUpdate(row.id, "category", v); };
  const handleFix = v => { setFixGroup(v); onUpdate(row.id, "fixGroup", v || null); };

  const isFixed = !!fixGroup;

  return (
    <tr style={{borderBottom:"1px solid #f2f2f7", background:isFixed?"#fafafe":"#fff"}}>
      <td style={tdS}><StableInput value={row.date}        onChange={v=>onUpdate(row.id,"date",v)}        placeholder="01.05.2026"   style={{...inp,minWidth:82}}/></td>
      <td style={tdS}><StableInput value={row.amount}      onChange={v=>onUpdate(row.id,"amount",v)}      placeholder="-750"         style={{...inp,minWidth:62}}/></td>
      <td style={tdS}><StableInput value={row.description} onChange={v=>onUpdate(row.id,"description",v)} placeholder="Beschreibung" style={{...inp,minWidth:120}}/></td>
      <td style={tdS}>
        <select value={category} onChange={e=>handleCat(e.target.value)} style={{...inp,minWidth:95,cursor:"pointer"}}>
          {CATS.map(c=><option key={c}>{c}</option>)}
        </select>
      </td>
      <td style={tdS}>
        <select value={fixGroup} onChange={e=>handleFix(e.target.value)} style={{...inp,minWidth:95,cursor:"pointer"}}>
          {FIX_GROUPS.map(c=><option key={c} value={c}>{c||"variabel"}</option>)}
        </select>
      </td>
      <td style={tdS}>
        <button onClick={()=>onRemove(row.id)} style={{background:"none",border:"none",color:"#c7c7cc",cursor:"pointer",fontSize:16,padding:"2px"}}>×</button>
      </td>
    </tr>
  );
}

// ─── NEW MONTH TAB ────────────────────────────────────────────────────────────
function NewMonthTab({ onSave, previousMonth }) {
  const [monthName, setMonthName] = useState("");
  const [saved, setSaved] = useState(false);

  const prevFixTxns = (previousMonth?.transactions||[]).filter(t=>t.fixGroup);
  const makeInitial = () => prevFixTxns.length > 0
    ? prevFixTxns.map(t=>({ id:t.id+"_new", date:"", amount:String(t.amount), description:t.description, category:t.category, fixGroup:t.fixGroup||"" }))
    : [
        { id:"r1", date:"", amount:"-750", description:"Miete Hamburg",  category:"Wohnen",       fixGroup:"Wohnen"       },
        { id:"r2", date:"", amount:"-309", description:"uniVersa PKV",   category:"Versicherung", fixGroup:"Versicherung" },
        { id:"r3", date:"", amount:"",     description:"Gehalt",         category:"Einkommen",    fixGroup:""             },
      ];

  const [rows, setRows] = useState(makeInitial);

  const addRow = () =>
    setRows(r=>[...r, { id:"r"+Date.now(), date:"", amount:"", description:"", category:"Sonstiges", fixGroup:"" }]);

  const removeRow = id => setRows(r=>r.filter(x=>x.id!==id));

  const updateRow = (id, field, value) =>
    setRows(r=>r.map(x=>x.id===id ? {...x,[field]:value} : x));

  const handleSave = async () => {
    if (!monthName.trim()) { alert("Bitte Monat angeben (z.B. Mai 2026)"); return; }
    const transactions = rows
      .filter(r=>r.description && r.amount)
      .map(r=>({
        id: Date.now()+Math.random(),
        date: r.date || "01."+monthName,
        amount: parseFloat(r.amount),
        description: r.description,
        category: r.category || "Sonstiges",
        fixGroup: r.fixGroup || null,
      }));
    await onSave({ month:monthName, key:monthName.toLowerCase().replace(/\s+/g,"-"), transactions, portfolio:previousMonth?.portfolio||[] });
    setSaved(true); setTimeout(()=>setSaved(false),3000);
  };

  const inp = { border:"none", background:"#f2f2f7", borderRadius:8, padding:"7px 9px", fontSize:11, color:"#1c1c1e", outline:"none", width:"100%", boxSizing:"border-box", fontFamily:"inherit" };
  const thS = { padding:"8px 8px", textAlign:"left", color:"#8e8e93", fontWeight:700, fontSize:10, whiteSpace:"nowrap", borderBottom:"1px solid #f2f2f7", background:"#f9f9fb" };
  const tdS = { padding:"4px 5px", verticalAlign:"middle" };

  return (
    <div>
      <Card style={{padding:"16px 18px"}}>
        <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",textTransform:"uppercase",letterSpacing:"0.06em",marginBottom:6}}>Monat</div>
        <StableInput value={monthName} onChange={setMonthName} placeholder="z.B. Mai 2026"
          style={{border:"none",background:"#f2f2f7",borderRadius:12,padding:"12px 14px",fontSize:16,fontWeight:800,color:"#1c1c1e",outline:"none",width:"100%",boxSizing:"border-box",fontFamily:"inherit"}}/>
      </Card>

      <SecLabel>Transaktionen</SecLabel>
      {prevFixTxns.length>0 && (
        <div style={{fontSize:11,color:"#8e8e93",marginBottom:8,padding:"0 2px"}}>
          🔒 Fixkosten aus <b>{previousMonth?.month}</b> vorausgefüllt — bitte Datum anpassen und variable Ausgaben ergänzen. Negativ = Ausgabe, Positiv = Einnahme.
        </div>
      )}

      <Card style={{padding:0,overflow:"hidden"}}>
        <div style={{overflowX:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse",minWidth:520}}>
            <thead>
              <tr>
                <th style={thS}>Datum</th>
                <th style={thS}>Betrag €</th>
                <th style={thS}>Beschreibung</th>
                <th style={thS}>Kategorie</th>
                <th style={thS}>Fix-Gruppe</th>
                <th style={{...thS,width:28}}/>
              </tr>
            </thead>
            <tbody>
              {rows.map(row=>(
                <NewMonthRow key={row.id} row={row} onUpdate={updateRow} onRemove={removeRow} inp={inp} tdS={tdS}/>
              ))}
            </tbody>
          </table>
        </div>
        <button onClick={addRow} style={{width:"100%",background:"none",border:"none",padding:"12px",fontSize:12,fontWeight:600,color:"#8e8e93",cursor:"pointer",fontFamily:"inherit",borderTop:"1px solid #f2f2f7"}}>
          + Zeile hinzufügen
        </button>
      </Card>

      <button onClick={handleSave} style={{width:"100%",background:"#1c1c1e",color:"#fff",border:"none",borderRadius:14,padding:"16px",fontSize:15,fontWeight:800,cursor:"pointer",fontFamily:"inherit",boxShadow:"0 2px 10px rgba(0,0,0,0.18)",marginTop:4}}>
        {saved?"✓ Gespeichert!":"Monat speichern →"}
      </button>
    </div>
  );
}

// ─── DASHBOARD ────────────────────────────────────────────────────────────────
function Dashboard({ session }) {
  const userId = session.user.id;
  const [allMonths, setAllMonths] = useState([]);
  const [activeMonth, setActiveMonth] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    loadAllData(userId)
      .then(months => {
        setAllMonths(months);
        if (months.length > 0) setActiveMonth(months[months.length - 1].key);
        setLoaded(true);
      })
      .catch(e => { setLoadError(e.message); setLoaded(true); });
  }, [userId]);

  const handleNewMonth = useCallback(async nd => {
    try {
      await createMonth(userId, nd.key, nd.month);
      await Promise.all([
        saveTransactions(userId, nd.key, nd.transactions),
        nd.portfolio?.length > 0 ? savePortfolio(userId, nd.key, nd.portfolio) : Promise.resolve(),
      ]);
      setAllMonths(prev => {
        const filtered = prev.filter(m => m.key !== nd.key);
        return [...filtered, nd].sort((a, b) => a.key.localeCompare(b.key));
      });
      setActiveMonth(nd.key);
      setActiveTab("overview");
    } catch (e) { console.error("Fehler beim Speichern:", e); }
  }, [userId]);

  const handleUpdateTransactions = useCallback(async txns => {
    setAllMonths(prev => prev.map(m => m.key === activeMonth ? { ...m, transactions: txns } : m));
    try { await saveTransactions(userId, activeMonth, txns); } catch (e) { console.error(e); }
  }, [userId, activeMonth]);

  const handleUpdatePortfolio = useCallback(async port => {
    setAllMonths(prev => prev.map(m => m.key === activeMonth ? { ...m, portfolio: port } : m));
    try { await savePortfolio(userId, activeMonth, port); } catch (e) { console.error(e); }
  }, [userId, activeMonth]);

  const cur = allMonths.find(m => m.key === activeMonth) || { month: "", key: "", transactions: [], portfolio: [] };
  const curIdx = allMonths.findIndex(m => m.key === activeMonth);
  const previousMonth = curIdx > 0 ? allMonths[curIdx - 1] : allMonths[allMonths.length - 1];

  const TABS = [
    { key:"overview",     icon:"⊙", label:"Übersicht"     },
    { key:"transactions", icon:"↕", label:"Transaktionen" },
    { key:"portfolio",    icon:"◈", label:"Portfolio"     },
    { key:"new",          icon:"+", label:"Neuer Monat"   },
  ];

  if (!loaded) return (
    <div style={{minHeight:"100vh",background:"#f2f2f7",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"-apple-system,BlinkMacSystemFont,sans-serif"}}>
      <div style={{color:"#8e8e93",fontSize:14}}>Lade…</div>
    </div>
  );

  if (loadError) return (
    <div style={{minHeight:"100vh",background:"#f2f2f7",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"-apple-system,BlinkMacSystemFont,sans-serif"}}>
      <div style={{color:"#ff3b30",fontSize:14,textAlign:"center",padding:20}}>Fehler beim Laden: {loadError}</div>
    </div>
  );

  return (
    <div style={{minHeight:"100vh",background:"#f2f2f7",fontFamily:"-apple-system,BlinkMacSystemFont,'SF Pro Display','Helvetica Neue',sans-serif",maxWidth:480,margin:"0 auto"}}>
      <div style={{background:"rgba(255,255,255,0.96)",backdropFilter:"blur(20px)",borderBottom:"1px solid #e5e5ea",padding:"14px 20px 12px",position:"sticky",top:0,zIndex:100}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
          <div>
            <div style={{fontSize:10,fontWeight:700,color:"#8e8e93",letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:4}}>Finanzübersicht</div>
            <div style={{fontSize:22,fontWeight:800,color:"#1c1c1e",letterSpacing:"-0.5px",marginBottom:allMonths.length>0?10:0}}>{cur.month || "Kein Monat"}</div>
          </div>
          <button onClick={()=>supabase.auth.signOut()} style={{background:"none",border:"1px solid #e5e5ea",borderRadius:8,padding:"6px 12px",fontSize:11,color:"#8e8e93",cursor:"pointer",fontFamily:"inherit",marginTop:4,flexShrink:0}}>
            Abmelden
          </button>
        </div>
        {allMonths.length > 0 && <MonthPills allMonths={allMonths} activeMonth={activeMonth} onSelect={key=>{setActiveMonth(key);setActiveTab("overview");}}/>}
      </div>

      <div style={{padding:"14px 14px 100px"}}>
        {allMonths.length === 0 && activeTab !== "new" ? (
          <div style={{textAlign:"center",padding:"60px 20px",color:"#8e8e93"}}>
            <div style={{fontSize:32,marginBottom:12}}>📊</div>
            <div style={{fontSize:16,fontWeight:700,color:"#3a3a3c",marginBottom:8}}>Noch keine Daten</div>
            <div style={{fontSize:13}}>Starte mit dem Tab <b>+ Neuer Monat</b></div>
          </div>
        ) : (
          <>
            {activeTab==="overview"     && <OverviewTab data={cur}/>}
            {activeTab==="transactions" && <TransactionsTab data={cur} onUpdateTransactions={handleUpdateTransactions}/>}
            {activeTab==="portfolio"    && <PortfolioTab data={cur} onUpdatePortfolio={handleUpdatePortfolio}/>}
          </>
        )}
        {activeTab==="new" && <NewMonthTab onSave={handleNewMonth} previousMonth={previousMonth}/>}
      </div>

      <div style={{position:"fixed",bottom:0,left:"50%",transform:"translateX(-50%)",width:"100%",maxWidth:480,background:"rgba(255,255,255,0.94)",backdropFilter:"blur(24px)",borderTop:"1px solid #e5e5ea",display:"flex",padding:"6px 4px 22px",zIndex:200}}>
        {TABS.map(t=>(
          <button key={t.key} onClick={()=>setActiveTab(t.key)} style={{flex:1,border:"none",background:"none",padding:"4px",cursor:"pointer",display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
            <div style={{width:38,height:38,borderRadius:11,background:activeTab===t.key?"#1c1c1e":"transparent",display:"flex",alignItems:"center",justifyContent:"center",fontSize:t.key==="new"?20:15,color:activeTab===t.key?"#fff":"#8e8e93",transition:"all 0.15s ease"}}>
              {t.icon}
            </div>
            <span style={{fontSize:9,color:activeTab===t.key?"#1c1c1e":"#8e8e93",fontWeight:activeTab===t.key?700:400}}>{t.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── ROOT APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setChecking(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });
    return () => subscription.unsubscribe();
  }, []);

  if (checking) return (
    <div style={{minHeight:"100vh",background:"#f2f2f7",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"-apple-system,BlinkMacSystemFont,sans-serif"}}>
      <div style={{color:"#8e8e93",fontSize:14}}>…</div>
    </div>
  );

  return session ? <Dashboard session={session} /> : <Auth />;
}
