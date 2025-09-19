import React, {useState} from 'react';

export default function App(){
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [role, setRole] = useState('');
  async function login(){
    const res = await fetch('http://localhost:3001/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('email').value,password:document.getElementById('password').value})});
    if(res.ok){ const data = await res.json(); setToken(data.token); localStorage.setItem('token', data.token); const p = JSON.parse(atob(data.token.split('.')[1])); setRole(p.role); } else { alert('falha'); }
  }
  function logout(){ setToken(''); localStorage.removeItem('token'); setRole(''); }

  if(!token) return (<div style={{padding:20}}><h2>Login</h2><input id='email' placeholder='email'/> <input id='password' placeholder='senha' type='password'/> <button onClick={login}>Entrar</button></div>);

  return (
    <div style={{padding:20}}>
      <h2>Aplicação Prontuário</h2>
      <button onClick={logout}>Sair</button>
      <p>Role: {role}</p>
      {role === 'administrativo' && <Administrative token={token} />}
      {(role === 'medico' || role === 'admin') && <Medical token={token} role={role} />}
    </div>
  );
}

function Administrative({token}){
  const [patients, setPatients] = React.useState([]);
  React.useEffect(()=>{ fetch('http://localhost:3001/patients',{headers:{Authorization:'Bearer '+token}}).then(r=>r.json()).then(setPatients); },[]);
  return (<div><h3>Área Administrativa</h3><ul>{patients.map(p=>(<li key={p.id}>{p.name} - {p.email}</li>))}</ul></div>);
}

function Medical({token, role}){
  const [patients, setPatients] = React.useState([]);
  const [selected, setSelected] = React.useState(null);
  const [consults, setConsults] = React.useState([]);
  const [quotas, setQuotas] = React.useState([]);

  React.useEffect(()=>{ fetch('http://localhost:3001/patients',{headers:{Authorization:'Bearer '+token}}).then(r=>r.json()).then(setPatients); fetch('http://localhost:3001/quotas',{headers:{Authorization:'Bearer '+token}}).then(r=>r.json()).then(setQuotas); },[]);

  function loadConsults(id){
    fetch('http://localhost:3001/consultations/'+id,{headers:{Authorization:'Bearer '+token}}).then(r=>r.json()).then(setConsults);
    setSelected(id);
  }
  function printHistory(){
    // open PDF in new tab; token included in Authorization header normally, but for quick demo user may download directly
    window.open('http://localhost:3001/patients/'+selected+'/history/pdf', '_blank');
  }
  function printMonthly(){
    const month = prompt('Informe mês YYYY-MM', new Date().toISOString().slice(0,7));
    window.open('http://localhost:3001/reports/monthly/pdf?month='+month, '_blank');
  }

  return (<div><h3>Área Médica</h3>
    <div style={{display:'flex',gap:20}}>
      <div>
        <h4>Pacientes</h4>
        <ul>{patients.map(p=>(<li key={p.id}><button onClick={()=>loadConsults(p.id)}>{p.name}</button></li>))}</ul>
      </div>
      <div>
        <h4>Consultas</h4>
        {selected ? <div><button onClick={printHistory}>Imprimir Histórico (PDF)</button><ul>{consults.map(c=>(<li key={c.id}>{c.date} - {c.type} - {c.specialty} - {c.status}</li>))}</ul></div> : <p>Selecione um paciente</p>}
      </div>
      <div>
        <h4>Cotas (por especialidade)</h4>
        <ul>{quotas.map(q=>(<li key={q.id}>{q.name} — {q.month} — total: {q.total_quota} usada: {q.used_quota}</li>))}</ul>
        {role==='admin' && <button onClick={()=>{const name=prompt('Nome da especialidade'); const month=prompt('Mês YYYY-MM'); const total=prompt('Total vagas'); fetch('http://localhost:3001/quotas',{method:'POST',headers:{'Content-Type':'application/json', Authorization:'Bearer '+token},body:JSON.stringify({name,month,total_quota:parseInt(total)})}).then(()=>alert('criado'))}}>Criar cota</button>}
      </div>
    </div>
    <div style={{marginTop:20}}><button onClick={printMonthly}>Imprimir relatório mensal (PDF)</button></div>
  </div>);
}
