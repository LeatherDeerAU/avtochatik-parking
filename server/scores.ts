import type {DatabaseSync} from 'node:sqlite';
import {RULES} from '../dist/net/trial.js';
import {carDescriptions} from '../dist/vehicles.js';

type Row={name:string,profile:string,ticks:number,mine:number,ghost:number,rules:number};
export function openScores(db:DatabaseSync){
  db.exec(`
    CREATE TABLE IF NOT EXISTS records(
      rules INTEGER NOT NULL, course TEXT NOT NULL, profile TEXT NOT NULL,
      driver INTEGER NOT NULL REFERENCES passes(id) ON DELETE CASCADE,
      ticks INTEGER NOT NULL CHECK(ticks>0), splits TEXT NOT NULL,
      PRIMARY KEY(rules,course,profile,driver)
    );
  `);
  if(!db.prepare("SELECT 1 FROM pragma_table_info('records') WHERE name='replay'").get())
    db.exec('ALTER TABLE records ADD COLUMN replay BLOB');
  const columns='SELECT rules,name,profile,ticks,driver=? AS mine,replay IS NOT NULL AS ghost FROM records JOIN passes ON driver=passes.id';
  const select=db.prepare(columns+' WHERE rules=? AND course=? ORDER BY ticks,driver,profile');
  const past=db.prepare(columns+' WHERE rules<? AND course=? ORDER BY rules DESC,ticks,driver,profile');
  const lookup=db.prepare('SELECT splits FROM records WHERE rules=? AND course=? AND profile=? AND driver=?');
  const save=db.prepare(`INSERT INTO records(rules,course,profile,driver,ticks,splits,replay) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(rules,course,profile,driver) DO UPDATE SET ticks=excluded.ticks,splits=excluded.splits,replay=excluded.replay
    WHERE excluded.ticks<records.ticks OR
      (excluded.ticks=records.ticks AND records.replay IS NULL AND excluded.replay IS NOT NULL)`);
  function board(driver:number,course:string,archive=false){
    return ((archive?past:select).all(driver,RULES,course) as Row[]).map(row=>({
      ...(archive?{rules:row.rules}:{}),
      name:row.name,model:carDescriptions.findIndex(c=>c.profile===row.profile),ticks:row.ticks,mine:!!row.mine,ghost:!archive&&!!row.ghost
    })).filter(r=>r.model>=0);
  }
  function ownerTargets(driver:number,course:string){
    return board(driver,course).filter(r=>{
      const car=carDescriptions[r.model];
      return !r.mine&&r.ghost&&!car.badge&&r.name.toLowerCase()===car.owner.toLowerCase();
    });
  }
  function personal(driver:number,course:string,model:number):number[]{
    const row=lookup.get(RULES,course,carDescriptions[model].profile,driver);
    return row?JSON.parse(String(row.splits)):[];
  }
  const recording=db.prepare(`SELECT replay,splits FROM records JOIN passes ON driver=passes.id
    WHERE rules=? AND course=? AND profile=? AND name=? AND ticks=? AND replay IS NOT NULL`);
  function ghost(course:string,model:number,name:string,ticks:number){
    if(typeof course!=='string'||typeof name!=='string'||!Number.isInteger(model)||
       !carDescriptions[model]||!Number.isInteger(ticks))return;
    const row=recording.get(RULES,course,carDescriptions[model].profile,name,ticks);
    if(!row)return;
    return {path:Buffer.from(row.replay as Uint8Array).toString('base64'),splits:JSON.parse(String(row.splits))};
  }
  function finish(driver:number,course:string,model:number,splits:number[],replay:Uint8Array|null=null){
    const ticks=splits.at(-1)!;
    const previous=personal(driver,course,model).at(-1);
    const improved=!!save.run(RULES,course,carDescriptions[model].profile,driver,ticks,JSON.stringify(splits),replay).changes
      && previous!==ticks;
    const rows=board(driver,course);
    const best=rows.find(r=>r.mine&&r.model===model)!.ticks;
    const faster=rows.filter(r=>r.ticks<best);
    return {ticks,best,improved,rank:1+faster.length,modelRank:1+faster.filter(r=>r.model===model).length,
      gap:best-rows[0].ticks};
  }
  return {board,personal,finish,ghost,ownerTargets};
}
