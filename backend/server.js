import express from 'express';
import sqlite3 from 'sqlite3';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import cors from 'cors';
import dotenv from 'dotenv';
import PDFDocument from 'pdfkit';
import bodyParser from 'body-parser';

dotenv.config();
const app = express();
app.use(cors());
app.use(bodyParser.json());

const db = new sqlite3.Database('./db.sqlite');
const PORT = process.env.PORT || 3001;
const SECRET = process.env.JWT_SECRET || 'segredo_local';

function auth(allowedRoles = null){
  return (req,res,next)=>{
    const header = req.headers.authorization;
    if(!header) return res.status(401).json({error:'token ausente'});
    const token = header.split(' ')[1];
    jwt.verify(token, SECRET, (err, payload)=>{
      if(err) return res.status(403).json({error:'token inválido'});
      req.user = payload;
      if(allowedRoles && !allowedRoles.includes(payload.role)) return res.status(403).json({error:'acesso negado'});
      next();
    });
  };
}

// Login public
app.post('/login', (req,res)=>{
  const {email, password} = req.body;
  if(!email || !password) return res.status(400).json({error:'email e senha obrigatórios'});
  db.get('SELECT * FROM users WHERE email=?',[email], async (err,row)=>{
    if(err) return res.status(500).json({error:err.message});
    if(!row) return res.status(401).json({error:'credenciais inválidas'});
    const ok = await bcrypt.compare(password, row.password);
    if(!ok) return res.status(401).json({error:'credenciais inválidas'});
    const token = jwt.sign({ id: row.id, role: row.role, name: row.name, email: row.email }, SECRET, { expiresIn: '8h' });
    res.json({ token });
  });
});

// ADMIN: create users (administrativo, medico, admin)
app.post('/users', auth(['admin']), async (req,res)=>{
  const { name, email, password, role } = req.body;
  if(!email || !password) return res.status(400).json({error:'email e senha obrigatórios'});
  const hash = await bcrypt.hash(password,10);
  db.run('INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)',[name,email,hash,role||'administrativo'], function(err){
    if(err) return res.status(400).json({error:err.message});
    res.status(201).json({id: this.lastID});
  });
});

// ADMIN: list users (only basic info)
app.get('/users', auth(['admin']), (req,res)=>{
  db.all('SELECT id,name,email,role FROM users', [], (err,rows)=>{
    if(err) return res.status(500).json({error:err.message});
    res.json(rows);
  });
});

// ADMIN: delete user
app.delete('/users/:id', auth(['admin']), (req,res)=>{
  db.run('DELETE FROM users WHERE id=?', [req.params.id], function(err){
    if(err) return res.status(500).json({error:err.message});
    if(this.changes === 0) return res.status(404).json({error:'usuário não encontrado'});
    res.json({deleted:true});
  });
});

// Administrative role: can view and edit patient personal data only
app.get('/patients', auth(['admin','administrativo','medico']), (req,res)=>{
  // administrativo sees only personal data for all patients; medico/admin full access but consultations endpoints control history
  db.all("SELECT id,name,email,role FROM users WHERE role!='admin'", [], (err,rows)=>{
    if(err) return res.status(500).json({error:err.message});
    // if requester is 'administrativo' hide sensitive columns (we keep simple fields)
    if(req.user.role === 'administrativo'){
      const limited = rows.map(r=>({id:r.id,name:r.name,email:r.email}));
      return res.json(limited);
    }
    res.json(rows);
  });
});

// Update patient personal data (administrativo can update personal fields, medico/admin can too)
app.put('/patients/:id', auth(['administrativo','medico','admin']), async (req,res)=>{
  const id = req.params.id;
  const { name, email, password } = req.body;
  if(password){
    const hash = await bcrypt.hash(password,10);
    db.run('UPDATE users SET name=?, email=?, password=? WHERE id=?', [name,email,hash,id], function(err){
      if(err) return res.status(500).json({error:err.message});
      res.json({updated:true});
    });
  } else {
    db.run('UPDATE users SET name=?, email=? WHERE id=?', [name,email,id], function(err){
      if(err) return res.status(500).json({error:err.message});
      res.json({updated:true});
    });
  }
});

// MEDICO/ADMIN: create consultation for a patient
app.post('/consultations', auth(['medico','admin']), (req,res)=>{
  const { user_id, date, type, specialty, notes } = req.body;
  if(!user_id || !date) return res.status(400).json({error:'user_id e date são obrigatórios'});
  db.run('INSERT INTO consultations (user_id,date,type,specialty,notes) VALUES (?,?,?,?,?)', [user_id,date,type||'consulta',specialty||'',notes||''], function(err){
    if(err) return res.status(500).json({error:err.message});
    // increment quota used for that specialty / month
    const month = date.slice(0,7);
    if(specialty){
      db.run('UPDATE specialty_quotas SET used_quota = used_quota + 1 WHERE name=? AND month=?', [specialty, month]);
    }
    res.status(201).json({id:this.lastID});
  });
});

// LIST consultations for a patient (medico/admin or the patient himself)
app.get('/consultations/:user_id', auth(['medico','admin','administrativo']), (req,res)=>{
  const { user_id } = req.params;
  // administrativo cannot see consultations/history
  if(req.user.role === 'administrativo' && req.user.role !== 'admin') return res.status(403).json({error:'acesso negado'});
  if(req.user.role !== 'admin' && req.user.role !== 'medico' && Number(req.user.id) !== Number(user_id)) return res.status(403).json({error:'acesso negado'});
  db.all('SELECT * FROM consultations WHERE user_id=? ORDER BY date DESC', [user_id], (err,rows)=>{
    if(err) return res.status(500).json({error:err.message});
    res.json(rows);
  });
});

// Generate patient history PDF (medico/admin)
app.get('/patients/:id/history/pdf', auth(['medico','admin']), (req,res)=>{
  const id = req.params.id;
  db.get('SELECT id,name,email FROM users WHERE id=?',[id], (err,user)=>{
    if(err || !user) return res.status(404).json({error:'paciente não encontrado'});
    db.all('SELECT date,type,specialty,status,notes FROM consultations WHERE user_id=? ORDER BY date DESC',[id], (e,rows)=>{
      if(e) return res.status(500).json({error:e.message});
      // generate PDF with pdfkit
      const doc = new PDFDocument();
      res.setHeader('Content-Type','application/pdf');
      res.setHeader('Content-Disposition',`attachment; filename="historico_${user.name.replace(/\s+/g,'_')}.pdf"`);
      doc.pipe(res);
      doc.fontSize(18).text(`Histórico de Consultas - ${user.name}`, {underline:true});
      doc.moveDown();
      rows.forEach(r=>{
        doc.fontSize(12).text(`${r.date} | ${r.type} | ${r.specialty || '—'} | ${r.status} `);
        if(r.notes) doc.text('  Observações: '+r.notes);
        doc.moveDown(0.5);
      });
      doc.end();
    });
  });
});

// Generate monthly report PDF (medico/admin) - with counts of realizadas and nao_realizadas, filter by specialty
app.get('/reports/monthly/pdf', auth(['medico','admin']), (req,res)=>{
  // query params: month=YYYY-MM, specialty (optional)
  const month = req.query.month;
  const specialty = req.query.specialty;
  if(!month) return res.status(400).json({error:'month required (YYYY-MM)'});
  let params = [month+'%'];
  let q = 'SELECT status, COUNT(*) as cnt FROM consultations WHERE date LIKE ?';
  if(specialty){ q += ' AND specialty = ?'; params.push(specialty); }
  q += ' GROUP BY status';
  db.all(q, params, (err,rows)=>{
    if(err) return res.status(500).json({error:err.message});
    // Build simple summary and PDF
    const doc = new PDFDocument();
    res.setHeader('Content-Type','application/pdf');
    res.setHeader('Content-Disposition',`attachment; filename="relatorio_${month}.pdf"`);
    doc.pipe(res);
    doc.fontSize(18).text(`Relatório Mensal - ${month}`, {underline:true});
    if(specialty) doc.fontSize(12).text(`Especialidade: ${specialty}`);
    doc.moveDown();
    let total = 0;
    rows.forEach(r=>{ total += r.cnt; doc.fontSize(12).text(`${r.status}: ${r.cnt}`); });
    doc.moveDown();
    doc.fontSize(12).text(`Total consultas (mês): ${total}`);
    doc.end();
  });
});

// Quotas endpoints: list, update
app.get('/quotas', auth(['medico','admin']), (req,res)=>{
  const month = req.query.month || (new Date().toISOString().slice(0,7));
  db.all('SELECT * FROM specialty_quotas WHERE month=?',[month], (err,rows)=>{
    if(err) return res.status(500).json({error:err.message});
    res.json(rows);
  });
});

app.post('/quotas', auth(['admin']), (req,res)=>{
  const { name, month, total_quota } = req.body;
  db.run('INSERT INTO specialty_quotas (name,month,total_quota,used_quota) VALUES (?,?,?,0)', [name,month,total_quota], function(err){
    if(err) return res.status(500).json({error:err.message});
    res.json({id:this.lastID});
  });
});

app.put('/quotas/:id', auth(['admin']), (req,res)=>{
  const id = req.params.id;
  const { total_quota, used_quota } = req.body;
  db.run('UPDATE specialty_quotas SET total_quota=?, used_quota=? WHERE id=?', [total_quota, used_quota, id], function(err){
    if(err) return res.status(500).json({error:err.message});
    res.json({updated:true});
  });
});

app.listen(PORT, ()=>console.log(`Servidor rodando na porta ${PORT}`));
