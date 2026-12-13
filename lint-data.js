#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const htmlPath = path.join(root, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const lines = html.split(/\r?\n/);

function extractModel() {
  const m = html.match(/const Model = \(\(\) => \{[\s\S]*?return \{[\s\S]*?\};\s*\}\)\(\);/);
  if (!m) throw new Error('Could not locate Model IIFE in index.html');
  const sb = { module: { exports: null } };
  vm.runInNewContext(`${m[0]}\nmodule.exports = Model;`, sb);
  return sb.module.exports;
}

function extractEmbeddedData() {
  const idxLW = lines.findIndex(l => /^const LegacyWords\s*=/.test(l));
  const idxD = lines.findIndex(l => /^\s*const DATA\s*=/.test(l));
  const idxD2 = lines.findIndex(l => /^const DATA2\s*=/.test(l));
  if (idxLW < 0 || idxD < 0 || idxD2 < 0) {
    throw new Error('Could not locate LegacyWords / DATA / DATA2 in index.html');
  }
  const sb = {};
  vm.runInNewContext([
    lines[idxLW].replace(/^const\s+/, 'var '),
    lines[idxD].replace(/^\s*const\s+/, 'var '),
    lines[idxD2].replace(/^const\s+/, 'var ')
  ].join('\n'), sb);
  return {
    LegacyWords: sb.LegacyWords,
    DATA: sb.DATA,
    DATA2: sb.DATA2,
    lineNumbers: { LegacyWords: idxLW + 1, DATA: idxD + 1, DATA2: idxD2 + 1 }
  };
}

function analyzeData() {
  const Model = extractModel();
  const { LegacyWords, DATA, DATA2, lineNumbers } = extractEmbeddedData();

  const lwDupWordKeys = new Map();
  const lwDupDeva = new Map();
  const lwMissingDeva = [];
  const lwMissingMeaning = [];
  const lwMissingRegister = [];
  const lwRegisterCounts = {};
  const lwRegisterTypos = [];
  const lwEmptyArrays = [];

  const normKey = value => Model.key(String(value || '')).replace(/[़]/gu, '');

  const seenWord = new Map();
  const seenDeva = new Map();
  LegacyWords.forEach((row, idx) => {
    const k = Model.key(row.word);
    if (!seenWord.has(k)) seenWord.set(k, []);
    seenWord.get(k).push({ idx, word: row.word, register: row.register || '' });

    if (row.deva && row.deva.trim()) {
      const dk = row.deva.trim();
      if (!seenDeva.has(dk)) seenDeva.set(dk, []);
      seenDeva.get(dk).push({ idx, word: row.word, deva: dk });
    } else {
      lwMissingDeva.push(row.word);
    }

    if (!row.meaning || !String(row.meaning).trim()) lwMissingMeaning.push(row.word);
    if (!row.register || !String(row.register).trim()) {
      lwMissingRegister.push(row.word);
    } else {
      const reg = String(row.register);
      lwRegisterCounts[reg] = (lwRegisterCounts[reg] || 0) + 1;
      if (/Bol-chaal/i.test(reg)) lwRegisterTypos.push({ idx, word: row.word, register: reg });
    }

    for (const [field, val] of Object.entries(row)) {
      if (Array.isArray(val) && val.length === 0) {
        lwEmptyArrays.push({ word: row.word, field });
      }
    }
  });

  for (const [k, list] of seenWord.entries()) {
    if (list.length > 1) lwDupWordKeys.set(k, list);
  }
  for (const [dk, list] of seenDeva.entries()) {
    if (list.length > 1) lwDupDeva.set(dk, list);
  }

  // Cross-reference & ID checks on DATA
  const genreIds = new Set(DATA.genres.map(g => g.id));
  const haalatCodes = new Set(DATA.haalats.map(h => h.code));
  const sitCodes = new Set(DATA.situations.map(s => s.code));
  const wordIds = new Set(DATA.words.map(w => w.id));
  const trackIds = new Set(DATA.tracks.map(t => t.id));

  const checkDupIds = (arr, field) => {
    const seen = new Set();
    const dups = [];
    for (const item of arr) {
      const id = item[field];
      if (seen.has(id)) dups.push(id);
      seen.add(id);
    }
    return dups;
  };

  const dataDupIds = {
    genres: checkDupIds(DATA.genres, 'id'),
    haalats: checkDupIds(DATA.haalats, 'code'),
    situations: checkDupIds(DATA.situations, 'code'),
    words: checkDupIds(DATA.words, 'id'),
    tracks: checkDupIds(DATA.tracks, 'id'),
    tests: checkDupIds(DATA.tests, 'id')
  };

  const dataWordKeyDups = [];
  const seenDataWordKeys = new Map();
  const dataMissingDeva = [];
  const dataEmptyArrays = [];
  const dataProvisionalEmptyLinks = [];
  const brokenRefs = [];

  for (const w of DATA.words) {
    const wk = normKey(w.roman);
    if (seenDataWordKeys.has(wk)) dataWordKeyDups.push([seenDataWordKeys.get(wk), w.id, wk]);
    else seenDataWordKeys.set(wk, w.id);

    if (!w.deva || !String(w.deva).trim()) dataMissingDeva.push(w.id);
    const isGrowthWord = Boolean(w.provisional) || String(w.id || '').startsWith('PG');
    if (!Array.isArray(w.haalats) || w.haalats.length === 0) {
      (isGrowthWord ? dataProvisionalEmptyLinks : dataEmptyArrays).push({ scope: 'DATA.words', id: w.id, field: 'haalats' });
    }
    if (!Array.isArray(w.situations) || w.situations.length === 0) {
      (isGrowthWord ? dataProvisionalEmptyLinks : dataEmptyArrays).push({ scope: 'DATA.words', id: w.id, field: 'situations' });
    }
    if (!Array.isArray(w.formsRoman) || w.formsRoman.length === 0) dataEmptyArrays.push({ scope: 'DATA.words', id: w.id, field: 'formsRoman' });
    if (!Array.isArray(w.formsDeva) || w.formsDeva.length === 0) dataEmptyArrays.push({ scope: 'DATA.words', id: w.id, field: 'formsDeva' });

    for (const hc of (w.haalats || [])) {
      if (!haalatCodes.has(hc)) brokenRefs.push({ from: `DATA.words[${w.id}].haalats`, ref: hc });
    }
    for (const sc of (w.situations || [])) {
      if (!sitCodes.has(sc)) brokenRefs.push({ from: `DATA.words[${w.id}].situations`, ref: sc });
    }
    for (const gid of (w.genres || [])) {
      if (!genreIds.has(gid)) brokenRefs.push({ from: `DATA.words[${w.id}].genres`, ref: gid });
    }
  }

  for (const h of DATA.haalats) {
    if (!genreIds.has(h.genre)) brokenRefs.push({ from: `DATA.haalats[${h.code}].genre`, ref: h.genre });
    if (!Array.isArray(h.words) || h.words.length === 0) dataEmptyArrays.push({ scope: 'DATA.haalats', id: h.code, field: 'words' });
    if (!Array.isArray(h.situations) || h.situations.length === 0) dataEmptyArrays.push({ scope: 'DATA.haalats', id: h.code, field: 'situations' });
    for (const hw of (h.words || [])) {
      if (!wordIds.has(hw.wordId)) brokenRefs.push({ from: `DATA.haalats[${h.code}].words`, ref: hw.wordId });
    }
    for (const sc of (h.situations || [])) {
      if (!sitCodes.has(sc)) brokenRefs.push({ from: `DATA.haalats[${h.code}].situations`, ref: sc });
    }
  }

  for (const s of DATA.situations) {
    if (!Array.isArray(s.topWords) || s.topWords.length === 0) dataEmptyArrays.push({ scope: 'DATA.situations', id: s.code, field: 'topWords' });
    if (!Array.isArray(s.haalats) || s.haalats.length === 0) dataEmptyArrays.push({ scope: 'DATA.situations', id: s.code, field: 'haalats' });
    for (const tw of (s.topWords || [])) {
      if (!wordIds.has(tw.wordId)) brokenRefs.push({ from: `DATA.situations[${s.code}].topWords`, ref: tw.wordId });
    }
    for (const tid of (s.pairTrackIds || [])) {
      if (!trackIds.has(tid)) brokenRefs.push({ from: `DATA.situations[${s.code}].pairTrackIds`, ref: tid });
    }
    for (const hc of (s.haalats || [])) {
      if (!haalatCodes.has(hc)) brokenRefs.push({ from: `DATA.situations[${s.code}].haalats`, ref: hc });
    }
  }

  // DATA2 cross-references & empty checks
  for (const wid of Object.keys(DATA2.parivaar || {})) {
    if (!wordIds.has(wid)) brokenRefs.push({ from: 'DATA2.parivaar', ref: wid });
    const entry = DATA2.parivaar[wid];
    if (!entry || Object.values(entry).every(arr => !Array.isArray(arr) || arr.length === 0)) {
      dataEmptyArrays.push({ scope: 'DATA2.parivaar', id: wid, field: 'all' });
    }
  }
  for (const hc of Object.keys(DATA2.phrasesDraft || {})) {
    if (!haalatCodes.has(hc)) brokenRefs.push({ from: 'DATA2.phrasesDraft', ref: hc });
    if (!Array.isArray(DATA2.phrasesDraft[hc]) || DATA2.phrasesDraft[hc].length === 0) {
      dataEmptyArrays.push({ scope: 'DATA2.phrasesDraft', id: hc, field: 'phrases' });
    }
  }
  for (const hc of Object.keys(DATA2.phrasesOwn || {})) {
    if (!haalatCodes.has(hc)) brokenRefs.push({ from: 'DATA2.phrasesOwn', ref: hc });
  }
  for (const listKey of ['moods', 'dhaanche', 'filler', 'bahar', 'ghule']) {
    if (!Array.isArray(DATA2[listKey]) || DATA2[listKey].length === 0) {
      dataEmptyArrays.push({ scope: 'DATA2', id: listKey, field: listKey });
    }
  }

  // Bidirectional consistency check between haalats.words <-> words.haalats (informational)
  const bidirectionalMismatches = [];
  for (const h of DATA.haalats) {
    for (const hw of (h.words || [])) {
      const wObj = DATA.words.find(w => w.id === hw.wordId);
      if (wObj && !(wObj.haalats || []).includes(h.code)) {
        bidirectionalMismatches.push({ haalat: h.code, wordId: hw.wordId, note: 'word in haalat.words missing from word.haalats' });
      }
    }
  }

  const hardErrors = [];
  if (lwRegisterTypos.length) hardErrors.push(`${lwRegisterTypos.length} Bol-chaal register label inconsistencies`);
  if (brokenRefs.length) hardErrors.push(`${brokenRefs.length} broken cross-references`);
  const dupIdTotal = Object.values(dataDupIds).reduce((s, a) => s + a.length, 0);
  if (dupIdTotal) hardErrors.push(`${dupIdTotal} duplicate IDs inside DATA`);

  return {
    lineNumbers,
    totals: {
      legacyWords: LegacyWords.length,
      dataGenres: DATA.genres.length,
      dataHaalats: DATA.haalats.length,
      dataSituations: DATA.situations.length,
      dataWords: DATA.words.length,
      dataTracks: DATA.tracks.length,
      data2Parivaar: Object.keys(DATA2.parivaar || {}).length
    },
    legacyWords: {
      duplicateWordKeysCount: lwDupWordKeys.size,
      duplicateWordKeys: Object.fromEntries(lwDupWordKeys),
      duplicateDevaCount: lwDupDeva.size,
      duplicateDeva: Object.fromEntries(lwDupDeva),
      missingDevaCount: lwMissingDeva.length,
      missingMeaningCount: lwMissingMeaning.length,
      missingRegisterCount: lwMissingRegister.length,
      registerCounts: lwRegisterCounts,
      registerTypos: lwRegisterTypos,
      emptyArrays: lwEmptyArrays
    },
    data: {
      duplicateIds: dataDupIds,
      duplicateWordKeys: dataWordKeyDups,
      missingDeva: dataMissingDeva,
      emptyArrays: dataEmptyArrays,
      provisionalEmptyLinks: dataProvisionalEmptyLinks,
      brokenRefs,
      bidirectionalMismatches
    },
    hardErrors
  };
}

if (require.main === module) {
  const report = analyzeData();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('WORDSHIP Data Hygiene Report');
    console.log('============================');
    console.log(`Source lines: LegacyWords=${report.lineNumbers.LegacyWords}, DATA=${report.lineNumbers.DATA}, DATA2=${report.lineNumbers.DATA2}`);
    console.log(`Totals: LegacyWords=${report.totals.legacyWords}, DATA.words=${report.totals.dataWords}, haalats=${report.totals.dataHaalats}, situations=${report.totals.dataSituations}, tracks=${report.totals.dataTracks}, DATA2.parivaar=${report.totals.data2Parivaar}`);
    console.log('\nLegacyWords Audit:');
    console.log(`- Missing deva: ${report.legacyWords.missingDevaCount} / ${report.totals.legacyWords}`);
    console.log(`- Missing meaning: ${report.legacyWords.missingMeaningCount} / ${report.totals.legacyWords}`);
    console.log(`- Missing register: ${report.legacyWords.missingRegisterCount} / ${report.totals.legacyWords}`);
    console.log(`- Duplicate normalized word keys: ${report.legacyWords.duplicateWordKeysCount}`);
    console.log(`- Duplicate deva strings: ${report.legacyWords.duplicateDevaCount}`);
    console.log(`- Empty arrays: ${report.legacyWords.emptyArrays.length}`);
    console.log(`- Register distribution: ${JSON.stringify(report.legacyWords.registerCounts)}`);
    console.log(`- Register hyphen inconsistencies ('Bol-chaal'): ${report.legacyWords.registerTypos.length}`);
    console.log('\nDATA & DATA2 Integrity:');
    console.log(`- Duplicate IDs in DATA: ${JSON.stringify(report.data.duplicateIds)}`);
    console.log(`- Duplicate roman keys in DATA.words: ${report.data.duplicateWordKeys.length}`);
    console.log(`- Missing deva in DATA.words: ${report.data.missingDeva.length}`);
    console.log(`- Empty required arrays in DATA/DATA2: ${report.data.emptyArrays.length}`);
    console.log(`- Unlinked provisional/PG optional arrays: ${report.data.provisionalEmptyLinks.length}`);
    console.log(`- Broken cross-references: ${report.data.brokenRefs.length}`);
    console.log(`- Bidirectional haalat<->word asymmetry warnings: ${report.data.bidirectionalMismatches.length}`);
    console.log(`\nHard errors: ${report.hardErrors.length ? report.hardErrors.join('; ') : 'NONE'}`);
  }
  if (report.hardErrors.length && process.argv.includes('--strict')) {
    process.exitCode = 1;
  }
}

module.exports = { analyzeData };
