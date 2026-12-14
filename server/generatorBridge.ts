import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getVtuModelPaper, listVtuModelPapersMetadata } from './vtuCatalog.ts';

export interface BankQuestion {
  qid: string;
  topic: string;
  difficulty: string;
  setter_id: number;
  text: string;
  marks: number;
}

export interface ManifestPaper {
  paper_id: string;
  question_ids: string[];
  total_marks: number;
  sha256: string;
}

interface CachedGeneratedData {
  bank: BankQuestion[];
  questionsById: Map<string, string>;
  papers: ManifestPaper[];
  papersById: Map<string, ManifestPaper>;
}

let cached: CachedGeneratedData | null = null;

export function loadGeneratedData(): CachedGeneratedData {
  if (cached) {
    return cached;
  }

  const folder = path.resolve(process.cwd(), 'paper_generation');
  const bankRaw = fs.readFileSync(path.join(folder, 'question_bank.json'), 'utf-8').replace(/^\uFEFF/, '');
  const manifestRaw = fs.readFileSync(path.join(folder, 'papers_manifest.json'), 'utf-8').replace(/^\uFEFF/, '');

  const bank = JSON.parse(bankRaw) as BankQuestion[];
  const manifest = JSON.parse(manifestRaw) as { papers: ManifestPaper[] };

  const questionsById = new Map<string, string>();
  for (const q of bank) {
    questionsById.set(q.qid, q.text);
  }

  const papersById = new Map<string, ManifestPaper>();
  for (const p of manifest.papers) {
    papersById.set(p.paper_id, p);
  }

  cached = {
    bank,
    questionsById,
    papers: manifest.papers,
    papersById,
  };

  return cached;
}

export function listGeneratedPapers() {
  const { papers } = loadGeneratedData();
  const vtuPapers = listVtuModelPapersMetadata();
  const manifestPapers = papers.map((p) => ({
    paper_id: p.paper_id,
    question_count: p.question_ids.length,
    total_marks: p.total_marks,
    sha256: p.sha256,
  }));
  return {
    vtu_papers: vtuPapers,
    papers: manifestPapers,
  };
}

export function getGeneratedPaper(paperId: string) {
  const vtu = getVtuModelPaper(paperId);
  if (vtu) {
    const digest = crypto
      .createHash('sha256')
      .update(JSON.stringify({ paper_id: vtu.paper_id, questions: vtu.questions }), 'utf-8')
      .digest('hex');
    return {
      paper_id: vtu.paper_id,
      subject_code: vtu.subject_code,
      subject_name: vtu.subject_name,
      questions: vtu.questions,
      total_marks: vtu.total_marks,
      sha256: digest,
    };
  }

  const { questionsById, papersById } = loadGeneratedData();
  const paper = papersById.get(paperId);
  if (!paper) {
    throw new Error('Generated paper not found');
  }

  // Matches Python: json.dumps({"paper_id": paper_id, "question_ids": paper["question_ids"]}, separators=(",", ":"), sort_keys=True)
  const payload = JSON.stringify({
    paper_id: paperId,
    question_ids: paper.question_ids,
  });

  const digest = crypto.createHash('sha256').update(payload, 'utf-8').digest('hex');
  if (digest !== paper.sha256) {
    throw new Error('Paper integrity check failed');
  }

  return {
    paper_id: paperId,
    subject_code: null,
    subject_name: null,
    questions: paper.question_ids.map((qid) => questionsById.get(qid) ?? ''),
    total_marks: paper.total_marks,
    sha256: digest,
  };
}
