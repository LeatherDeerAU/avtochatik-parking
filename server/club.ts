import {openCareer} from './career.ts';
import {period} from './daily.ts';
import {openDaily} from './daily.ts';
import {openScores} from './scores.ts';
import {courses} from '../dist/courses.js';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import type {IncomingMessage,ServerResponse} from 'node:http';

const day=86400000;
const secret=()=>randomBytes(32).toString('base64url');
const digest=(key:string)=>createHash('sha256').update(key).digest('hex');
const cookieName=(id:number)=>'avtochatik_'+id;
const rejected='Ссылка уже использована, отозвана или истекла. Попроси новую.';
export type Driver={id:number,name:string,owner:number,until:number};
class Invalid extends Error {}

export function openClub(memory=false,external:URL|null=null){
  const dir=new URL('./data/',import.meta.url);
  if(!memory)mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(memory?':memory:':fileURLToPath(new URL('club.sqlite',dir)));
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS passes(
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL,
      invite TEXT UNIQUE, expires INTEGER NOT NULL,
      name TEXT, normalized TEXT UNIQUE, session TEXT UNIQUE, until INTEGER
    );
    CREATE TABLE IF NOT EXISTS room_invite(
      id INTEGER PRIMARY KEY CHECK(id=1), hash TEXT NOT NULL, expires INTEGER NOT NULL,
      remaining INTEGER NOT NULL CHECK(remaining>=0)
    );
  `);
  const scores=openScores(db),daily=openDaily(db),career=openCareer(db);
  let rollover=0;
  function settle(now=Date.now()){
    if(now<rollover)return false;
    transaction(()=>career.settle(now));
    rollover=period(now).ends;
    return true;
  }
  settle();
  function issue(owner=false){
    const code=secret();
    const expires=Date.now()+(owner?15*60000:day);
    if(owner)db.exec('DELETE FROM passes WHERE owner=1 AND name IS NULL');
    const {lastInsertRowid}=db.prepare('INSERT INTO passes(owner,invite,expires) VALUES (?,?,?)')
      .run(+owner,digest(code),expires);
    return {code,id:Number(lastInsertRowid),expires};
  }
  function issueRoom(){
    const code=secret(),expires=Date.now()+30*day,remaining=100;
    db.prepare('INSERT OR REPLACE INTO room_invite(id,hash,expires,remaining) VALUES(1,?,?,?)')
      .run(digest(code),expires,remaining);
    return {code,expires,remaining};
  }
  // Called inside claim's transaction. Duplicate nicknames don't consume a place.
  function joinRoom(hash:string,now:number){
    const used=db.prepare('UPDATE room_invite SET remaining=remaining-1 WHERE hash=? AND expires>? AND remaining>0').run(hash,now);
    if(!used.changes)throw new Invalid('Ссылка на комнату недействительна или закончились места. Попроси новую.');
    const {lastInsertRowid}=db.prepare('INSERT INTO passes(owner,expires) VALUES (0,?)').run(now);
    return {id:lastInsertRowid,owner:0};
  }
  function claim(code:unknown,raw:unknown,room:boolean){
    if(typeof code!=='string'||!/^[\w-]{43}$/.test(code))throw new Invalid(rejected);
    const name=typeof raw==='string'?raw.trim().normalize('NFKC').replace(/ +/g,' '):'';
    if(!/^[A-Za-zА-Яа-яЁё0-9][A-Za-zА-Яа-яЁё0-9 ._-]{1,17}$/.test(name))
      throw new Invalid('Ник от 2 до 18 знаков. Начни с буквы или цифры. Можно добавить пробел, точку, дефис или _.');
    const normalized=name.toLowerCase(),now=Date.now(),key=secret();
    db.exec('BEGIN IMMEDIATE');
    try{
      const pass=room?joinRoom(digest(code),now):db.prepare('SELECT id,owner FROM passes WHERE invite=? AND expires>?').get(digest(code),now);
      if(!pass)throw new Invalid(rejected);
      // A host key, issued only from the console, rotates the old host session.
      if(pass.owner){
        for(const table of ['badges','attempts','reviews'])
          db.prepare('UPDATE '+table+' SET driver=? WHERE driver IN (SELECT id FROM passes WHERE owner=1)').run(pass.id);
        db.prepare('UPDATE awards SET driver=? WHERE driver IN (SELECT id FROM passes WHERE owner=1)').run(pass.id);
        db.prepare('UPDATE records SET driver=? WHERE driver IN (SELECT id FROM passes WHERE owner=1)').run(pass.id);
        db.prepare('DELETE FROM passes WHERE owner=1 AND id<>?').run(pass.id);
      }
      if(db.prepare('SELECT id FROM passes WHERE normalized=?').get(normalized))
        throw new Invalid('Этот ник занят. Выбери другой.');
      db.prepare('UPDATE passes SET invite=NULL,name=?,normalized=?,session=?,until=? WHERE id=?')
        .run(name,normalized,digest(key),now+30*day,pass.id);
      db.exec('COMMIT');
      return {id:Number(pass.id),owner:!!pass.owner,name,until:now+30*day,key};
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  const lookup=db.prepare('SELECT id,name,owner,until FROM passes WHERE id=? AND session=? AND until>?');
  function authenticate(cookie:string|undefined,id:unknown){
    if(typeof id!=='number'||!Number.isSafeInteger(id)||id<1)return;
    const prefix=cookieName(id)+'=';
    const key=cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith(prefix))?.slice(prefix.length);
    if(!key)return;
    return lookup.get(id,digest(key),Date.now()) as Driver|undefined;
  }
  const current=db.prepare('SELECT id FROM passes WHERE id=? AND until>?');
  function active(id:number){
    return !!current.get(id,Date.now());
  }
  let credits=60,last=Date.now();
  async function handle(req:IncomingMessage,res:ServerResponse,kick:(id:number)=>void){
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    const reply=(status:number,data:unknown)=>{res.writeHead(status).end(JSON.stringify(data));};
    const now=Date.now();
    credits=Math.min(60,credits+(now-last)/100);
    last=now;
    if(credits<1)return reply(429,{error:'Слишком много запросов. Попробуй чуть позже.'});
    credits--;
    if(req.method!=='POST'||req.headers.origin!==(external?.origin??'http://'+req.headers.host)||
       req.headers['content-type']!=='application/json')return reply(403,{error:'Нет доступа'});
    try{
      let text='';
      for await(const part of req){
        if(part.length+text.length>1024)return reply(413,{error:'Слишком большой запрос'});
        text+=part;
      }
      settle(now);
      const body=JSON.parse(text);
      if(!body||typeof body!=='object')throw new Invalid('Неверный запрос');
      if(req.url==='/club/claim'){
        const {key,...driver}=claim(body.code,body.name,body.room===true);
        res.setHeader('Set-Cookie',cookieName(driver.id)+'='+key+'; HttpOnly; SameSite=Strict; Max-Age=2592000; Path=/'+(external?'; Secure':''));
        return reply(200,{driver});
      }
      const me=authenticate(req.headers.cookie,body.id);
      if(req.url==='/club/me')return reply(200,{driver:me??null});
      if(req.url==='/club/profile'){
        if(!me)return reply(403,{error:'Нужен пропуск в комнату'});
        if('title' in body&&!transaction(()=>career.select(me.id,body.title)))
          throw new Invalid('Сначала открой этот титул.');
        return reply(200,career.profile(me.id,Date.now()));
      }
      if(req.url==='/club/daily'){
        if(!me)return reply(403,{error:'Нужен пропуск в комнату'});
        const targets=courses.flatMap(t=>scores.ownerTargets(me.id,t.id).map(r=>({...r,course:t.id})));
        return reply(200,{...daily.report(me.id),targets});
      }
      if(req.url==='/club/ghost'){
        if(!me)return reply(403,{error:'Нужен пропуск в комнату'});
        const ghost=scores.ghost(body.course,body.model,body.name,body.ticks);
        if(!ghost)return reply(404,{error:'Запись уже недоступна. Обнови таблицу.'});
        return reply(200,ghost);
      }
      if(req.url==='/club/scores'){
        if(!me)return reply(403,{error:'Нужен пропуск в комнату'});
        if(!courses.some(t=>t.id===body.course))throw new Invalid('Неизвестный маршрут');
        return reply(200,{rows:scores.board(me.id,body.course,body.archive===true)});
      }
      if(!me?.owner)return reply(403,{error:'Доступ только у организатора'});
      switch(req.url){
        case '/club/room':
          return reply(201,issueRoom());
        case '/club/close-room':
          db.exec('DELETE FROM room_invite');
          return reply(200,{ok:true});
        case '/club/list':
          return reply(200,{room:db.prepare('SELECT remaining,expires FROM room_invite WHERE expires>? AND remaining>0').get(now),
            passes:db.prepare('SELECT id,name,expires,until FROM passes WHERE owner=0 ORDER BY id DESC').all()});
        case '/club/create':
          db.prepare('DELETE FROM passes WHERE owner=0 AND name IS NULL AND expires<=?').run(now);
          return reply(201,issue());
        case '/club/revoke':
          if(!Number.isSafeInteger(body.pass)||!db.prepare('DELETE FROM passes WHERE id=? AND owner=0').run(body.pass).changes)
            throw new Invalid('Пропуск уже отозван');
          kick(body.pass);
          return reply(200,{ok:true});
        default:return reply(404,{error:'Неизвестный запрос'});
      }
    }catch(e){
      if(e instanceof Invalid||e instanceof SyntaxError)return reply(400,{error:e instanceof Invalid?e.message:'Неверный запрос'});
      reply(500,{error:'Не удалось сохранить изменения'});
    }
  }
  function transaction<T>(fn:()=>T){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  return {issue,issueRoom,authenticate,active,handle,scores,daily,career,settle,transaction};
}
