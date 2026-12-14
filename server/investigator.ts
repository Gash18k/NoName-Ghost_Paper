import { loadGeneratedData } from './generatorBridge.ts';
import { VTU_MODEL_PAPERS } from './vtuCatalog.ts';

// --- Preprocess (port of trail 2/investigation/preprocess.py) ---

const NUMBERING_RE = /^\s*(?:(?:q|question)\s*\.?\s*\d+\s*[.):\-]?|\d+\s*[.)](?!\d)|\(\d+\))\s*/i;

export function cleanQuestion(text: string): string {
  return text.replace(NUMBERING_RE, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function splitQuestions(leak: string): string[] {
  return leak
    .split(/\r?\n/)
    .map((line) => cleanQuestion(line))
    .filter(Boolean);
}

// --- Fuzzy Token Sort Ratio (port of rapidfuzz.fuzz.token_sort_ratio) ---

function lcsLength(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;
  let prev = new Uint16Array(n + 1);
  let curr = new Uint16Array(n + 1);
  for (let i = 1; i <= m; i++) {
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      if (chA === b.charCodeAt(j - 1)) {
        curr[j] = prev[j - 1] + 1;
      } else {
        curr[j] = curr[j - 1] > prev[j] ? curr[j - 1] : prev[j];
      }
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
    curr.fill(0);
  }
  return prev[n];
}

function tokenSortRatio(a: string, b: string): number {
  const s1 = a.trim().split(/\s+/).filter(Boolean).sort().join(' ');
  const s2 = b.trim().split(/\s+/).filter(Boolean).sort().join(' ');
  const total = s1.length + s2.length;
  if (total === 0) return 1;
  return (2 * lcsLength(s1, s2)) / total;
}

// --- TF-IDF Char_wb (3..5) Matcher (port of trail 2/investigation/matcher.py) ---

function extractCharWbNgrams(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  const words = text.split(/\s+/).filter(Boolean);
  for (const w of words) {
    const padded = ` ${w} `;
    for (let n = 3; n <= 5; n++) {
      if (padded.length < n) continue;
      for (let i = 0; i <= padded.length - n; i++) {
        const gram = padded.slice(i, i + n);
        counts.set(gram, (counts.get(gram) ?? 0) + 1);
      }
    }
  }
  return counts;
}

interface SparseVec {
  indices: Int32Array;
  values: Float64Array;
}

class Matcher {
  ids: string[];
  texts: string[];
  byId: Map<string, string>;
  private vocab = new Map<string, number>();
  private idf: Float64Array;
  private docVecs: SparseVec[];
  private postings: Array<Array<{ docIdx: number; weight: number }>>;
  private threshold: number;

  constructor(questions: Array<{ id: string; text: string }>, threshold = 0.65) {
    this.ids = questions.map((q) => q.id);
    this.texts = questions.map((q) => cleanQuestion(q.text));
    this.byId = new Map(this.ids.map((id, idx) => [id, this.texts[idx]]));
    this.threshold = threshold;

    const nDocs = this.texts.length;
    const docGrams = this.texts.map((t) => extractCharWbNgrams(t));
    const df = new Map<string, number>();

    for (const grams of docGrams) {
      for (const gram of grams.keys()) {
        if (!this.vocab.has(gram)) {
          this.vocab.set(gram, this.vocab.size);
        }
        df.set(gram, (df.get(gram) ?? 0) + 1);
      }
    }

    const vocabSize = this.vocab.size;
    this.idf = new Float64Array(vocabSize);
    for (const [gram, idx] of this.vocab.entries()) {
      const count = df.get(gram) ?? 0;
      this.idf[idx] = Math.log((1 + nDocs) / (1 + count)) + 1;
    }

    this.postings = Array.from({ length: vocabSize }, () => []);
    this.docVecs = docGrams.map((grams, docIdx) => {
      const len = grams.size;
      const indices = new Int32Array(len);
      const values = new Float64Array(len);
      let normSq = 0;
      let k = 0;
      for (const [gram, tf] of grams.entries()) {
        const termIdx = this.vocab.get(gram)!;
        const w = tf * this.idf[termIdx];
        indices[k] = termIdx;
        values[k] = w;
        normSq += w * w;
        k++;
      }
      const norm = Math.sqrt(normSq) || 1;
      for (let i = 0; i < len; i++) {
        values[i] /= norm;
        this.postings[indices[i]].push({ docIdx, weight: values[i] });
      }
      return { indices, values };
    });
  }

  match(leaked: string[]): Array<[string | null, number]> {
    if (leaked.length === 0) return [];

    const nDocs = this.texts.length;
    const out: Array<[string | null, number]> = [];

    for (const text of leaked) {
      const grams = extractCharWbNgrams(text);
      const qEntries: Array<{ termIdx: number; weight: number }> = [];
      let normSq = 0;
      for (const [gram, tf] of grams.entries()) {
        const termIdx = this.vocab.get(gram);
        if (termIdx === undefined) continue;
        const w = tf * this.idf[termIdx];
        qEntries.push({ termIdx, weight: w });
        normSq += w * w;
      }

      const sims = new Float64Array(nDocs);
      if (normSq > 0) {
        const norm = Math.sqrt(normSq);
        for (const { termIdx, weight } of qEntries) {
          const qw = weight / norm;
          for (const posting of this.postings[termIdx]) {
            sims[posting.docIdx] += qw * posting.weight;
          }
        }
      }

      // Top 5 indices by TF-IDF cosine similarity
      const topIndices: number[] = [];
      for (let idx = 0; idx < nDocs; idx++) {
        if (topIndices.length < 5) {
          topIndices.push(idx);
          topIndices.sort((a, b) => sims[a] - sims[b]);
        } else if (sims[idx] > sims[topIndices[0]]) {
          topIndices[0] = idx;
          topIndices.sort((a, b) => sims[a] - sims[b]);
        }
      }

      let bestScore = -1;
      let bestIdx = 0;
      for (const idx of topIndices) {
        const combined = (sims[idx] + tokenSortRatio(text, this.texts[idx])) / 2;
        if (combined > bestScore) {
          bestScore = combined;
          bestIdx = idx;
        }
      }

      const rounded = Math.round(bestScore * 1000) / 1000;
      out.push([bestScore >= this.threshold ? this.ids[bestIdx] : null, rounded]);
    }

    return out;
  }
}

// --- Analyser (port of trail 2/investigation/analyser.py) ---

class Analyser {
  private setter = new Map<string, string>();
  private col = new Map<string, number>();
  private papers: string[];
  private paperSets: Uint8Array[];

  constructor(
    questions: Array<{ id: string; setter: string }>,
    assignments: Record<string, string[]>
  ) {
    questions.forEach((q, idx) => {
      this.setter.set(q.id, q.setter);
      this.col.set(q.id, idx);
    });
    this.papers = Object.keys(assignments);
    const numQ = questions.length;
    this.paperSets = this.papers.map((pid) => {
      const row = new Uint8Array(numQ);
      for (const qid of assignments[pid]) {
        const c = this.col.get(qid);
        if (c !== undefined) {
          row[c] = 1;
        }
      }
      return row;
    });
  }

  analyse(matchedIds: Array<string | null>, total: number) {
    const ids = Array.from(new Set(matchedIds.filter((x): x is string => x !== null))).sort();
    const found = matchedIds.filter((x) => x !== null).length;

    const idCols = ids.map((id) => this.col.get(id)!);
    const hits = this.paperSets.map((row) => {
      let sum = 0;
      for (const c of idCols) sum += row[c];
      return sum;
    });

    const rankedIdx = this.papers
      .map((_, p) => p)
      .filter((p) => hits[p] > 0)
      .sort((a, b) => hits[b] - hits[a])
      .slice(0, 5);

    const ranking = rankedIdx.map((p) => ({
      paper_id: this.papers[p],
      matched: hits[p],
      share: ids.length > 0 ? Math.round((hits[p] / ids.length) * 100) / 100 : 0,
    }));

    const res: {
      ranking: Array<{ paper_id: string; matched: number; share: number }>;
      result: string;
      suspects: Array<{ paper_id: string; matched: number; only_this_paper: string[] }>;
      setter: string | null;
      confidence: string;
      reason: string;
    } = {
      ranking,
      result: 'inconclusive',
      suspects: [],
      setter: null,
      confidence: 'low',
      reason: '',
    };

    if (total === 0 || found / total < 0.4) {
      res.result = 'likely_fabricated';
      res.reason = 'Few questions match the bank';
      return res;
    }

    if (ids.length < 12) {
      res.reason = 'Too few matched questions';
      return res;
    }

    const setterCounts = new Map<string, number>();
    for (const id of ids) {
      const s = this.setter.get(id) ?? '';
      setterCounts.set(s, (setterCounts.get(s) ?? 0) + 1);
    }
    let topSetter = '';
    let topSetterCount = 0;
    for (const [s, count] of setterCounts.entries()) {
      if (count > topSetterCount) {
        topSetter = s;
        topSetterCount = count;
      }
    }
    if (topSetterCount / ids.length >= 0.8) {
      res.result = 'setter_memory';
      res.setter = topSetter;
      res.confidence = 'medium';
      res.reason = `${topSetterCount} of ${ids.length} matched questions come from one setter`;
      return res;
    }

    // H: papers x matched questions
    const H: Uint8Array[] = this.paperSets.map((row) => {
      const sub = new Uint8Array(idCols.length);
      for (let i = 0; i < idCols.length; i++) {
        sub[i] = row[idCols[i]];
      }
      return sub;
    });

    const top = this.papers
      .map((_, p) => p)
      .sort((a, b) => hits[b] - hits[a])
      .slice(0, 30);

    const minGain = Math.max(4, Math.round(0.08 * ids.length));
    let best: number[] | null = null;
    let covered = 0;

    const countUnion = (combo: number[]): number => {
      let c = 0;
      for (let i = 0; i < ids.length; i++) {
        for (const p of combo) {
          if (H[p][i]) {
            c++;
            break;
          }
        }
      }
      return c;
    };

    for (const k of [1, 2, 3]) {
      let bestCombo: number[] = [];
      let bestComboCount = -1;

      if (k === 1) {
        for (let a = 0; a < top.length; a++) {
          const c = countUnion([top[a]]);
          if (c > bestComboCount) {
            bestComboCount = c;
            bestCombo = [top[a]];
          }
        }
      } else if (k === 2) {
        for (let a = 0; a < top.length; a++) {
          for (let b = a + 1; b < top.length; b++) {
            const c = countUnion([top[a], top[b]]);
            if (c > bestComboCount) {
              bestComboCount = c;
              bestCombo = [top[a], top[b]];
            }
          }
        }
      } else {
        for (let a = 0; a < top.length; a++) {
          for (let b = a + 1; b < top.length; b++) {
            for (let d = b + 1; d < top.length; d++) {
              const c = countUnion([top[a], top[b], top[d]]);
              if (c > bestComboCount) {
                bestComboCount = c;
                bestCombo = [top[a], top[b], top[d]];
              }
            }
          }
        }
      }

      if (best === null || bestComboCount - covered >= minGain) {
        best = bestCombo;
        covered = bestComboCount;
      }
    }

    const bestPapers = best ?? [];
    const coverage = covered / ids.length;
    let margin = ids.length;

    for (const p of bestPapers) {
      const rest = bestPapers.filter((x) => x !== p);
      const base = new Uint8Array(ids.length);
      for (let i = 0; i < ids.length; i++) {
        for (const r of rest) {
          if (H[r][i]) {
            base[i] = 1;
            break;
          }
        }
      }
      let own = 0;
      for (let i = 0; i < ids.length; i++) {
        if (H[p][i] && !base[i]) own++;
      }
      let maxOtherGain = 0;
      const bestSet = new Set(bestPapers);
      for (let q = 0; q < H.length; q++) {
        if (bestSet.has(q)) continue;
        let g = 0;
        for (let i = 0; i < ids.length; i++) {
          if (H[q][i] && !base[i]) g++;
        }
        if (g > maxOtherGain) maxOtherGain = g;
      }
      margin = Math.min(margin, own - maxOtherGain);
    }

    if (coverage < 0.85 || margin < 3) {
      res.reason = 'No clear set of up to 3 papers explains the leak';
      return res;
    }

    for (const p of bestPapers) {
      const others = bestPapers.filter((x) => x !== p);
      const mine: string[] = [];
      const unique: string[] = [];
      for (let i = 0; i < ids.length; i++) {
        if (H[p][i]) {
          mine.push(ids[i]);
          const inOther = others.some((o) => H[o][i] === 1);
          if (!inOther) {
            unique.push(ids[i]);
          }
        }
      }
      res.suspects.push({
        paper_id: this.papers[p],
        matched: mine.length,
        only_this_paper: unique,
      });
    }

    res.suspects.sort((a, b) => b.matched - a.matched);
    res.result = bestPapers.length === 1 ? 'single_paper' : 'mixed_source';
    res.confidence = coverage >= 0.95 && margin >= 6 ? 'high' : 'medium';
    res.reason = `${covered} of ${ids.length} matched questions explained; lead of ${margin} over next paper`;
    return res;
  }
}

// --- Investigator Service ---

class Investigator {
  private matcher: Matcher;
  private analyser: Analyser;

  constructor(
    questions: Array<{ id: string; text: string; topic: string; setter: string }>,
    assignments: Record<string, string[]>
  ) {
    this.matcher = new Matcher(questions);
    this.analyser = new Analyser(questions, assignments);
  }

  investigate(leakedText: string) {
    const leaked = splitQuestions(leakedText);
    const matches = this.matcher.match(leaked);
    const report = this.analyser.analyse(
      matches.map((m) => m[0]),
      leaked.length
    );

    const evidence = leaked.map((text, idx) => {
      const [qid, score] = matches[idx];
      const status =
        qid === null ? 'unmatched' : text === this.matcher.byId.get(qid) ? 'exact' : 'modified';
      return {
        leaked: text,
        bank_id: qid,
        score,
        status,
      };
    });

    return {
      ...report,
      modified: evidence.filter((e) => e.status === 'modified').length,
      total: leaked.length,
      unmatched: matches.filter((m) => m[0] === null).length,
      evidence,
    };
  }
}

let cachedInvestigator: Investigator | null = null;

export function getInvestigator(): Investigator {
  if (cachedInvestigator) {
    return cachedInvestigator;
  }
  const { bank, papers } = loadGeneratedData();
  const questions = bank.map((q) => ({
    id: q.qid,
    text: q.text,
    topic: q.topic,
    setter: String(q.setter_id),
  }));
  const assignments: Record<string, string[]> = {};
  for (const p of papers) {
    assignments[p.paper_id] = p.question_ids;
  }

  VTU_MODEL_PAPERS.forEach((vtuPaper, pIdx) => {
    const qIds: string[] = [];
    vtuPaper.questions.forEach((text, qIdx) => {
      const qid = `${vtuPaper.paper_id}-Q${String(qIdx + 1).padStart(2, '0')}`;
      questions.push({
        id: qid,
        text,
        topic: `${vtuPaper.subject_code} ${vtuPaper.subject_name}`,
        setter: `VTU-Board-${(pIdx % 5) + 1}-${qIdx % 3}`,
      });
      qIds.push(qid);
    });
    assignments[vtuPaper.paper_id] = qIds;
  });

  cachedInvestigator = new Investigator(questions, assignments);
  return cachedInvestigator;
}

export function investigateLeak(leakedText: string) {
  return getInvestigator().investigate(leakedText);
}
