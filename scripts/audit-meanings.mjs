import { mkdirSync, writeFileSync } from 'node:fs';
import { originalBank, loadQuestionBank } from '../FE/data/question-bank/bank.js';
import { choiceMeaningInfo, plain } from '../FE/domain/study/meanings.js';
await loadQuestionBank();
const totals = {}, unresolved = new Map();
for (const [part, groups] of Object.entries(originalBank)) {
  const stats = totals[part] = { questions: 0, choices: 0, ko: 0, partial: 0, original: 0, missing: 0 };
  for (const [level, questions] of Object.entries(groups)) for (const q of questions) {
    stats.questions++;
    for (let i=0; i<q.a.length; i++) {
      const info=choiceMeaningInfo(q,i), status=info?.status || 'missing';
      stats.choices++; stats[status]++;
      if(status==='ko') continue;
      const choice=plain(q.a[i]);
      const surface=q.readingTest && i===q.c ? plain(q.w) : choice;
      const key=JSON.stringify([part,status,surface,info?.text || '']);
      if(!unresolved.has(key)) unresolved.set(key,{part,status,surface,exampleChoice:choice,existingGloss:info?.text||'',count:0,exampleQuestionId:q.id,exampleLevel:level});
      unresolved.get(key).count++;
    }
  }
}
console.table(totals);
const entries=[...unresolved.values()].sort((a,b)=>b.count-a.count||a.surface.localeCompare(b.surface,'ja'));
const out=new URL('../reports/',import.meta.url);
mkdirSync(out,{recursive:true});
writeFileSync(new URL('meaning-audit.json',out),JSON.stringify({definition:'All stored candidates, including fifth choices that may appear in a randomized four-choice question. ko is Korean explanation coverage, not independent linguistic validation.',totals,unresolvedGroups:entries.length},null,2)+'\n');
const cols=['part','status','surface','exampleChoice','existingGloss','count','exampleQuestionId','exampleLevel'];
const csv=v=>'"'+String(v).replaceAll('"','""')+'"';
writeFileSync(new URL('meaning-unresolved.csv',out),'\ufeff'+[cols.join(','),...entries.map(row=>cols.map(c=>csv(row[c])).join(','))].join('\r\n')+'\r\n');
if(process.argv.includes('--strict')&&entries.length) process.exitCode=1;
