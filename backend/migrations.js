import sqlite3 from 'sqlite3';
import bcrypt from 'bcrypt';

const db = new sqlite3.Database('./db.sqlite');

db.serialize(() => {
  db.run(`PRAGMA foreign_keys = ON;`);
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT UNIQUE,
    password TEXT,
    role TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS consultations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    date TEXT,
    type TEXT,
    specialty TEXT,
    status TEXT DEFAULT 'agendada', -- agendada, realizada, nao_realizada
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS specialty_quotas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    month TEXT, -- format YYYY-MM
    total_quota INTEGER,
    used_quota INTEGER DEFAULT 0
  )`);

  db.get('SELECT * FROM users WHERE email=?', ['admin@admin.com'], (err, row) => {
    if (!row) {
      bcrypt.hash('admin123', 10).then(hash => {
        db.run('INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)', ['Administrador','admin@admin.com',hash,'admin']);
        console.log('Admin criado: admin@admin.com / admin123');
      });
    }
  });

  // seed specialties default quotas for current month
  const month = new Date().toISOString().slice(0,7); // YYYY-MM
  const specialties = [
    'Fisioterapia','Psicologia infantil','Psicopedagogia','Ortopedista','Otorrino','Oftalmologista','Terapeuta ocupacional','Fonoaudiologia'
  ];
  specialties.forEach(name=>{
    db.get('SELECT * FROM specialty_quotas WHERE name=? AND month=?',[name,month], (e,row)=>{
      if(!row){
        db.run('INSERT INTO specialty_quotas (name,month,total_quota,used_quota) VALUES (?,?,?,?)',[name,month,100,0]);
      }
    });
  });

  console.log('Migrações executadas.');
  db.close();
});
