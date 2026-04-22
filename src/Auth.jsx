import { useState } from 'react'
import { supabase } from './supabase'

export default function Auth() {
  const [mode, setMode]         = useState('login')
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)
  const [success, setSuccess]   = useState('')

  const handle = async e => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) setError(error.message)
      } else {
        const { error } = await supabase.auth.signUp({ email, password })
        if (error) setError(error.message)
        else setSuccess('Konto erstellt! Bitte bestätige deine E-Mail, dann kannst du dich anmelden.')
      }
    } finally {
      setLoading(false)
    }
  }

  const inp = {
    width:'100%', boxSizing:'border-box', border:'none',
    background:'#f2f2f7', borderRadius:12, padding:'14px 16px',
    fontSize:15, color:'#1c1c1e', outline:'none', fontFamily:'inherit',
  }

  return (
    <div style={{minHeight:'100vh',background:'#f2f2f7',display:'flex',alignItems:'center',justifyContent:'center',fontFamily:"-apple-system,BlinkMacSystemFont,'SF Pro Display','Helvetica Neue',sans-serif"}}>
      <div style={{background:'#fff',borderRadius:24,boxShadow:'0 2px 20px rgba(0,0,0,0.10)',padding:'32px 28px',width:'100%',maxWidth:360}}>
        <div style={{fontSize:10,fontWeight:700,color:'#8e8e93',letterSpacing:'0.08em',textTransform:'uppercase',marginBottom:4}}>Finanzübersicht</div>
        <div style={{fontSize:24,fontWeight:800,color:'#1c1c1e',marginBottom:24}}>
          {mode === 'login' ? 'Anmelden' : 'Registrieren'}
        </div>

        <form onSubmit={handle}>
          <div style={{marginBottom:12}}>
            <input type="email" placeholder="E-Mail" value={email} onChange={e=>setEmail(e.target.value)} required style={inp}/>
          </div>
          <div style={{marginBottom:20}}>
            <input type="password" placeholder="Passwort" value={password} onChange={e=>setPassword(e.target.value)} required style={inp}/>
          </div>

          {error && (
            <div style={{color:'#ff3b30',fontSize:13,marginBottom:12,padding:'10px 14px',background:'#fff2f1',borderRadius:10}}>
              {error}
            </div>
          )}
          {success && (
            <div style={{color:'#34c759',fontSize:13,marginBottom:12,padding:'10px 14px',background:'#f0fff4',borderRadius:10}}>
              {success}
            </div>
          )}

          <button type="submit" disabled={loading} style={{width:'100%',background:'#1c1c1e',color:'#fff',border:'none',borderRadius:14,padding:'16px',fontSize:15,fontWeight:800,cursor:'pointer',fontFamily:'inherit',opacity:loading?0.6:1}}>
            {loading ? '…' : mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
          </button>
        </form>

        <button onClick={()=>{setMode(m=>m==='login'?'signup':'login');setError('');setSuccess('');}} style={{width:'100%',background:'none',border:'none',marginTop:14,fontSize:13,color:'#636366',cursor:'pointer',fontFamily:'inherit'}}>
          {mode === 'login' ? 'Noch kein Konto? Registrieren' : 'Bereits registriert? Anmelden'}
        </button>
      </div>
    </div>
  )
}
