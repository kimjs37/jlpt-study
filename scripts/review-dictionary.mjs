import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const tags = (xml, name) => [...xml.matchAll(new RegExp('<' + name + '>([^<]+)</' + name + '>', 'g'))]
  .map(match => match[1]);

export function loadDictionary(path, canonicalKana) {
  if (!path) return null;
  const archive = readFileSync(path);
  const xml = gunzipSync(archive).toString('utf8');
  const readings = new Map();
  for (const entry of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const forms = tags(entry[1], 'keb');
    const id = tags(entry[1], 'ent_seq')[0];
    for (const [, readingBlock] of entry[1].matchAll(/<r_ele>([\s\S]*?)<\/r_ele>/g)) {
      if (/<re_nokanji\b|&(ik|ok|rk);/.test(readingBlock)) continue;
      const reading = canonicalKana(tags(readingBlock, 'reb')[0]);
      const restrictions = tags(readingBlock, 're_restr');
      for (const form of restrictions.length ? restrictions : forms) {
        if (!readings.has(form)) readings.set(form, new Map());
        const byReading = readings.get(form);
        if (!byReading.has(reading)) byReading.set(reading, new Set());
        byReading.get(reading).add(id);
      }
    }
  }
  if (!readings.size) throw new Error('JMdict contains no usable kanji readings');
  return { readings, sha256: createHash('sha256').update(archive).digest('hex') };
}

export function reviewDictionaryReading(q, surface, kana, dictionary) {
  if (!dictionary || (!q.readingTest && !q.orthographyTest)) return {};
  const form = surface(q.w);
  const readings = dictionary.readings.get(form);
  if (!readings) return {};
  const expected = kana(q.r);
  const matches = q.a.map(choice => q.readingTest
    ? readings.get(kana(surface(choice)))
    : dictionary.readings.get(surface(choice))?.get(expected));
  if (!matches.some(Boolean)) return {};

  const attested = matches.flatMap((ids, i) => ids ? [{ position: i + 1, entryIds: [...ids] }] : []);
  return {
    dictionaryEvidence: { form, expected, attested },
    ...(q.readingTest && attested.length > 1 ? {
      answer: 'multiple_attested_readings',
      evidence: form + '의 독음으로 보기 ' + attested.map(item => item.position).join(', ') + '가 JMdict에 등록되어 있다. 문맥 또는 일반적인 독음 여부를 확인해야 한다.',
    } : {}),
  };
}
